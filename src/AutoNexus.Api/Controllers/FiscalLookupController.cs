using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using AutoNexus.Domain.Enums;
using AutoNexus.Domain.Interfaces;
using AutoNexus.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AutoNexus.Api.Controllers;

[ApiController]
[Authorize(Roles = "Admin,1")]
[Route("api/fiscal")]
public sealed class FiscalLookupController(AutoNexusDbContext db, ITenantContext tenant, IConfiguration config) : ControllerBase
{
    private static readonly HttpClient Client = new(new HttpClientHandler { AllowAutoRedirect = false })
    {
        Timeout = TimeSpan.FromSeconds(15)
    };

    private IConfigurationSection Store => config.GetSection($"Fiscal:Stores:{tenant.TenantId:D}");

    [HttpGet("settings")]
    public IActionResult Settings()
    {
        if (!tenant.HasTenant) return Forbid();
        return Ok(new
        {
            production = Store.GetValue<bool>("Production"),
            focus = !string.IsNullOrWhiteSpace(Store["FocusToken"]),
            nuvem = !string.IsNullOrWhiteSpace(Store["NuvemClientId"]) &&
                !string.IsNullOrWhiteSpace(Store["NuvemClientSecret"])
        });
    }

    [HttpPost("vehicles/{vehicleId:guid}/lookup")]
    public async Task<IActionResult> Lookup(Guid vehicleId, LookupInput input, CancellationToken ct)
    {
        if (!tenant.HasTenant) return Forbid();
        if (!await db.Vehicles.AnyAsync(x => x.Id == vehicleId && x.Status == VehicleStatus.Vendido, ct))
            return NotFound(new { message = "Venda não encontrada." });
        if (input.Provider is not ("focus" or "nuvem") ||
            !Regex.IsMatch(input.Reference ?? "", @"\A[A-Za-z0-9_-]{1,120}\z"))
            return BadRequest(new { message = "Confira o provedor e a referência da NF-e." });

        var cnpj = Store["Cnpj"];
        if (cnpj is null || !Regex.IsMatch(cnpj, @"\A[0-9]{14}\z"))
            return Conflict(new { message = "Configure o CNPJ fiscal da loja no servidor." });
        var production = Store.GetValue<bool>("Production");
        var focus = input.Provider == "focus";
        try
        {
            var credentials = focus ? Store["FocusToken"] : await NuvemToken(ct);
            if (string.IsNullOrWhiteSpace(credentials))
                return Conflict(new { message = "Credenciais fiscais indisponíveis ou recusadas." });

            var host = focus
                ? (production ? "api.focusnfe.com.br" : "homologacao.focusnfe.com.br")
                : (production ? "api.nuvemfiscal.com.br" : "api.sandbox.nuvemfiscal.com.br");
            var route = focus ? "v2/nfe" : "nfe";
            using var request = new HttpRequestMessage(HttpMethod.Get, $"https://{host}/{route}/{input.Reference}");
            request.Headers.Authorization = focus
                ? new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes(credentials + ":")))
                : new AuthenticationHeaderValue("Bearer", credentials);
            using var response = await Client.SendAsync(request, ct);
            if (response.StatusCode == HttpStatusCode.NotFound)
                return NotFound(new { message = "NF-e não encontrada no provedor." });
            if (!response.IsSuccessStatusCode)
                return StatusCode(502, new { message = "O provedor recusou a consulta fiscal." });

            using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
            var data = json.RootElement;
            if (Read(data, focus ? "cnpj_emitente" : "cpf_cnpj") != cnpj)
                return NotFound(new { message = "NF-e não identificada como pertencente à loja." });
            var authorization = data.TryGetProperty("autorizacao", out var details) ? details : default;
            return Ok(new
            {
                status = Read(data, "status"),
                key = Read(data, focus ? "chave_nfe" : "chave"),
                protocol = Read(data, "numero_protocolo") ?? Read(authorization, "numero_protocolo"),
                production
            });
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException ||
                                   ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            return StatusCode(502, new { message = "Não foi possível consultar o provedor fiscal." });
        }
    }

    private async Task<string?> NuvemToken(CancellationToken ct)
    {
        var id = Store["NuvemClientId"];
        var secret = Store["NuvemClientSecret"];
        if (string.IsNullOrWhiteSpace(id) || string.IsNullOrWhiteSpace(secret)) return null;
        using var body = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "client_credentials", ["client_id"] = id,
            ["client_secret"] = secret, ["scope"] = "nfe"
        });
        using var response = await Client.PostAsync("https://auth.nuvemfiscal.com.br/oauth/token", body, ct);
        if (!response.IsSuccessStatusCode) return null;
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        return Read(json.RootElement, "access_token");
    }

    private static string? Read(JsonElement json, string name) =>
        json.ValueKind == JsonValueKind.Object && json.TryGetProperty(name, out var value) &&
        value.ValueKind is JsonValueKind.String or JsonValueKind.Number ? value.ToString() : null;

    public sealed record LookupInput(string Provider, string Reference);
}

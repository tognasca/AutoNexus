using System.Data;
using System.Security.Cryptography;
using System.Text;
using AutoNexus.Domain.Entities;
using AutoNexus.Domain.Enums;
using AutoNexus.Domain.Interfaces;
using AutoNexus.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AutoNexus.Api.Controllers;

[ApiController]
[Route("api/integrations/olx")]
public sealed class OlxLeadsController(AutoNexusDbContext db, IConfiguration config, ITenantContext tenant) : ControllerBase
{
    [HttpGet("status")]
    [Authorize(Roles = "Admin,1")]
    public async Task<IActionResult> Status(CancellationToken ct)
    {
        if (!tenant.HasTenant) return Forbid();

        var lastReceivedAt = await db.Leads.Where(x => x.Source == "OLX")
            .MaxAsync(x => (DateTime?)x.CreatedAt, ct);
        return Ok(new { enabled = Token(tenant.TenantId) is { Length: >= 32 }, lastReceivedAt });
    }

    [HttpPost("leads/{companyId:guid}/{token}")]
    [AllowAnonymous]
    [RequestSizeLimit(32768)]
    public async Task<IActionResult> Receive(Guid companyId, string token, OlxLead input, CancellationToken ct)
    {
        var expected = Token(companyId);
        if (expected is null || expected.Length < 32 || token.Length != expected.Length ||
            !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(token), Encoding.UTF8.GetBytes(expected)) ||
            !await db.Tenants.AnyAsync(x => x.Id == companyId && x.IsActive, ct))
            return NotFound();

        if (string.IsNullOrWhiteSpace(input.ListId) || string.IsNullOrWhiteSpace(input.Source) || input.Source.Length > 40 ||
            input.Name?.Length > 160 || input.Phone?.Length > 30 || input.Email?.Length > 254 ||
            input.ExternalId?.Length > 152 || input.ListId.Length > 100)
            return BadRequest();

        tenant.SetTenantFromValidatedPortalLink(companyId);
        var identity = string.IsNullOrWhiteSpace(input.ExternalId)
            ? Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(System.Text.Json.JsonSerializer.Serialize(input))))
            : input.ExternalId.Trim();
        var externalId = "olx:" + identity;
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtext({companyId.ToString()}), hashtext({externalId}))", ct);
        if (await db.Leads.IgnoreQueryFilters().AnyAsync(x => x.TenantId == companyId &&
            x.Source == "OLX" && x.ExternalId == externalId, ct))
            return Ok();

        Guid? vehicleId = null;
        if (Guid.TryParse(input.AdId, out var adId) && await db.Vehicles.IgnoreQueryFilters()
            .AnyAsync(x => x.TenantId == companyId && x.Id == adId && x.Status != VehicleStatus.Vendido, ct))
            vehicleId = adId;
        var message = (input.Message ?? "").Trim();
        if (message.Length > 1000) message = message[..1000];
        var notes = $"Anúncio OLX {input.ListId.Trim()} · {input.Source.Trim()}\n{message}";
        var lead = new Lead(input.Name ?? "", input.Phone ?? "", input.Email, "OLX", notes, vehicleId, null);
        lead.SetExternalId(externalId);
        db.Leads.Add(lead);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Ok();
    }

    private string? Token(Guid companyId) => config[$"Olx:WebhookTokens:{companyId:D}"];

    public sealed record OlxLead(string? Source, string? AdId, string? ListId, string? Name,
        string? Phone, string? Email, string? Message, string? CreatedAt, string? ExternalId);
}

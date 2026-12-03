using AutoNexus.Domain.Entities;
using AutoNexus.Domain.Enums;
using AutoNexus.Domain.Interfaces;
using AutoNexus.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AutoNexus.Api.Controllers;

[ApiController]
[Authorize(Roles = "Admin,1")]
[Route("api/commercial-insights")]
public sealed class CommercialInsightsController(AutoNexusDbContext db, ITenantContext tenant) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        if (!tenant.HasTenant) return Forbid();
        var now = DateTime.UtcNow;
        var stock = await db.Vehicles.AsNoTracking().Include(x => x.Costs)
            .Where(x => x.Status == VehicleStatus.AVenda || x.Status == VehicleStatus.Reservado ||
                x.Status == VehicleStatus.EmTroca).ToListAsync(ct);
        var start = now.AddDays(-90);
        var leads = await db.Leads.AsNoTracking().Where(x => x.CreatedAt >= start)
            .Select(x => new { x.Source, x.Status }).ToListAsync(ct);
        return Ok(new
        {
            bands = new[] { 30, 60, 90 }.Select(min => new { min, count = stock.Count(x => x.CreatedAt <= now.AddDays(-min)) }),
            capital = stock.Sum(x => x.MarginBasis() + x.Costs.Sum(c => c.Value)),
            vehicles = stock.OrderBy(x => x.CreatedAt).Take(25).Select(x => new
            {
                x.Id,
                title = $"{x.Brand} {x.Model} · {x.ModelYear}",
                days = Math.Max(0, (int)(now - x.CreatedAt).TotalDays),
                x.ListedValue,
                cost = x.MarginBasis() + x.Costs.Sum(c => c.Value)
            }),
            channels = leads.GroupBy(x => x.Source, StringComparer.OrdinalIgnoreCase)
                .Select(x => new { source = x.Key, leads = x.Count(), sales = x.Count(l => l.Status == LeadStatus.Venda) })
                .OrderByDescending(x => x.leads).ThenBy(x => x.source)
        });
    }
}

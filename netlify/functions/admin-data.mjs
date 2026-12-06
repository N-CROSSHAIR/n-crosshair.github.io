// GET /admin-data?resource=<name> — protected analytics API.
// Requires a valid admin session cookie. Every query is parameterized.
import { ok, error, parseCookies } from "./_lib/http.mjs";
import { getSession, SESSION_COOKIE } from "./_lib/auth.mjs";
import { isConfigured, query } from "./_lib/db.mjs";

const ONLINE = `last_seen > now() - interval '3 minutes'`;

function num(v) {
  return v === null || v === undefined ? 0 : Number(v);
}

async function overview() {
  const r = await query(
    `select
       (select count(*) from installations where deleted_at is null and ${ONLINE}) as online_now,
       (select count(*) from download_events) as total_downloads,
       (select count(*) from download_events where created_at > now() - interval '24 hours') as downloads_24h,
       (select count(*) from installations where deleted_at is null) as total_installations,
       (select count(distinct installation_id) from heartbeats where created_at > now() - interval '24 hours') as active_24h,
       (select count(distinct installation_id) from heartbeats where created_at > now() - interval '7 days') as active_7d,
       (select count(distinct installation_id) from heartbeats where created_at > now() - interval '30 days') as active_30d,
       (select count(*) from installations where deleted_at is null and consent = true) as registered_devices`
  );
  const row = r.rows[0];
  const versions = await query(
    `select app_version as version, count(*)::int as count
       from installations where deleted_at is null
       group by app_version order by count desc, version asc`
  );
  return {
    online_now: num(row.online_now),
    total_downloads: num(row.total_downloads),
    downloads_24h: num(row.downloads_24h),
    total_installations: num(row.total_installations),
    active_24h: num(row.active_24h),
    active_7d: num(row.active_7d),
    active_30d: num(row.active_30d),
    registered_devices: num(row.registered_devices),
    versions: versions.rows,
    generated_at: new Date().toISOString(),
  };
}

async function liveUsers() {
  const r = await query(
    `select id, cpu_model, gpu_model, ram_gb, os_edition, os_version, app_version,
            first_seen, last_seen
       from installations
      where deleted_at is null and ${ONLINE}
      order by last_seen desc
      limit 500`
  );
  return { users: r.rows, count: r.rows.length };
}

async function devices(params) {
  const where = [`deleted_at is null`];
  const args = [];
  const q = params || {};
  if (q.online === "online") where.push(ONLINE);
  else if (q.online === "offline") where.push(`not (${ONLINE})`);
  if (q.version) { args.push(q.version); where.push(`app_version = $${args.length}`); }
  if (q.cpu) { args.push(`%${q.cpu}%`); where.push(`cpu_model ilike $${args.length}`); }
  if (q.gpu) { args.push(`%${q.gpu}%`); where.push(`gpu_model ilike $${args.length}`); }
  if (q.ram) { args.push(Number(q.ram)); where.push(`ram_gb = $${args.length}`); }
  if (q.os) { args.push(`%${q.os}%`); where.push(`os_version ilike $${args.length}`); }
  if (q.search) { args.push(`%${q.search}%`); where.push(`id::text ilike $${args.length}`); }

  const limit = Math.min(200, Math.max(1, Number(q.limit) || 50));
  const page = Math.max(1, Number(q.page) || 1);
  const offset = (page - 1) * limit;
  const whereSql = where.join(" and ");

  const countRes = await query(`select count(*)::int as count from installations where ${whereSql}`, args);
  const listRes = await query(
    `select id, app_version, cpu_model, gpu_model, ram_gb, os_edition, os_version, os_arch,
            display_width, display_height, first_seen, last_seen,
            (${ONLINE}) as online
       from installations where ${whereSql}
      order by last_seen desc
      limit ${limit} offset ${offset}`,
    args
  );
  return {
    devices: listRes.rows.map((d) => ({ ...d, online: d.online })),
    total: num(countRes.rows[0].count),
    page,
    limit,
  };
}

async function deviceDetail(params) {
  const id = params && params.id;
  if (!id) return null;
  const r = await query(
    `select * from installations where id = $1 limit 1`,
    [id]
  );
  if (r.rows.length === 0) return null;
  const beats = await query(
    `select created_at from heartbeats where installation_id = $1 order by created_at desc limit 50`,
    [id]
  );
  return { device: r.rows[0], recentHeartbeats: beats.rows };
}

async function hardware() {
  const [cpus, gpus, ram, windows, cores, categories] = await Promise.all([
    query(`select cpu_model as label, count(*)::int as count from installations
           where deleted_at is null and cpu_model is not null
           group by cpu_model order by count desc limit 25`),
    query(`select gpu_model as label, count(*)::int as count from installations
           where deleted_at is null and gpu_model is not null
           group by gpu_model order by count desc limit 25`),
    query(`select ram_gb as label, count(*)::int as count from installations
           where deleted_at is null and ram_gb is not null
           group by ram_gb order by ram_gb asc`),
    query(`select os_version as label, count(*)::int as count from installations
           where deleted_at is null and os_version is not null
           group by os_version order by count desc limit 25`),
    query(`select cpu_cores as label, count(*)::int as count from installations
           where deleted_at is null and cpu_cores is not null
           group by cpu_cores order by cpu_cores asc`),
    query(`select category, count(*)::int as count from (
             select case
               when ram_gb < 8 or cpu_cores <= 2 then 'Low-end'
               when ram_gb < 16 or cpu_cores <= 4 then 'Entry-level'
               when ram_gb < 32 or cpu_cores <= 8 then 'Mid-range'
               else 'High-end' end as category
             from installations
             where deleted_at is null and consent = true and ram_gb is not null
           ) t group by category`),
  ]);
  return {
    cpus: cpus.rows,
    gpus: gpus.rows,
    ram: ram.rows,
    windows: windows.rows,
    cores: cores.rows,
    categories: categories.rows,
    criteria: [
      "Low-end: RAM < 8 GB or CPU cores <= 2",
      "Entry-level: RAM < 16 GB or CPU cores <= 4",
      "Mid-range: RAM < 32 GB or CPU cores <= 8",
      "High-end: RAM >= 32 GB and CPU cores > 8",
    ],
    disclaimer:
      "Categories are rough hardware capability buckets based on RAM and CPU core count only. They are NOT gaming performance benchmarks.",
  };
}

async function downloads() {
  const [perDay, perVersion, total24] = await Promise.all([
    query(`select to_char(d.day, 'YYYY-MM-DD') as day, d.count::int as count from (
             select date_trunc('day', created_at)::date as day, count(*)::int as count
             from download_events where created_at > now() - interval '30 days'
             group by 1) d order by day asc`),
    query(`select installer_version as version, count(*)::int as count
           from download_events group by installer_version order by count desc`),
    query(`select count(*)::int as count from download_events where created_at > now() - interval '24 hours'`),
  ]);
  return {
    per_day: perDay.rows,
    per_version: perVersion.rows,
    last_24h: num(total24.rows[0].count),
  };
}

async function versions() {
  const r = await query(
    `select app_version as version, count(*)::int as count,
            sum(case when ${ONLINE} then 1 else 0 end)::int as online
       from installations where deleted_at is null
       group by app_version order by count desc`
  );
  return { versions: r.rows };
}

async function activity() {
  const [launches, heartbeats] = await Promise.all([
    query(`select to_char(d.day,'YYYY-MM-DD') as day, d.count::int as count from (
             select date_trunc('day', created_at)::date as day, count(*)::int as count
             from launch_events where created_at > now() - interval '30 days' group by 1) d order by day asc`),
    query(`select to_char(d.day,'YYYY-MM-DD') as day, d.count::int as count from (
             select date_trunc('day', created_at)::date as day, count(*)::int as count
             from heartbeats where created_at > now() - interval '30 days' group by 1) d order by day asc`),
  ]);
  return { launches: launches.rows, heartbeats: heartbeats.rows };
}

export const handler = async (event) => {
  if (event.httpMethod !== "GET") return error(405, "Method not allowed.");
  if (!isConfigured()) return error(503, "Backend not configured.");

  const cookies = parseCookies(event.headers?.cookie);
  const session = await getSession(cookies[SESSION_COOKIE]);
  if (!session) return error(401, "Not authenticated.");

  const resource = (event.queryStringParameters || {}).resource || "overview";

  try {
    let data;
    switch (resource) {
      case "overview": data = await overview(); break;
      case "live": data = await liveUsers(); break;
      case "devices": data = await devices(event.queryStringParameters); break;
      case "device": data = await deviceDetail(event.queryStringParameters); break;
      case "hardware": data = await hardware(); break;
      case "downloads": data = await downloads(); break;
      case "versions": data = await versions(); break;
      case "activity": data = await activity(); break;
      default: return error(404, "Unknown resource.");
    }
    if (data === null) return error(404, "Not found.");
    return ok(data);
  } catch (err) {
    console.error("admin-data error", err && err.message);
    return error(500, "Data error.");
  }
};
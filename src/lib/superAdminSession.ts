// Lazy supabase import — keeps the supabase vendor chunk OUT of the
// homepage critical path. SuperAdminProvider is mounted globally but the
// client is only fetched the first time a session/log function actually runs.
type SupabaseClientType = typeof import('@/integrations/supabase/client')['supabase'];
let supabaseClientPromise: Promise<SupabaseClientType> | null = null;
const getSupabase = (): Promise<SupabaseClientType> => {
  if (!supabaseClientPromise) {
    supabaseClientPromise = import('@/integrations/supabase/client').then(m => m.supabase);
  }
  return supabaseClientPromise;
};

interface GeoData {
  ip?: string;
  query?: string;
  city?: string;
  regionName?: string;
  country?: string;
  countryCode?: string;
  lat?: number;
  lon?: number;
  continent?: string;
  district?: string;
  // ip-api fields for detailed location
  as?: string;
  isp?: string;
  org?: string;
  timezone?: string;
}

interface DetailedGeo {
  ip: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  street_name: string | null;
  community_name: string | null;
  local_government: string | null;
  state_name: string | null;
  continent: string | null;
}

function parseUserAgent() {
  const ua = navigator.userAgent;
  let browser = 'Unknown';
  let os = 'Unknown';
  let deviceType = 'desktop';

  if (ua.includes('Firefox/')) browser = 'Firefox';
  else if (ua.includes('Edg/')) browser = 'Edge';
  else if (ua.includes('Chrome/') && !ua.includes('Edg/')) browser = 'Chrome';
  else if (ua.includes('Safari/') && !ua.includes('Chrome/')) browser = 'Safari';
  else if (ua.includes('Opera') || ua.includes('OPR/')) browser = 'Opera';

  if (ua.includes('Windows')) os = 'Windows';
  else if (ua.includes('Mac OS')) os = 'macOS';
  else if (ua.includes('Linux')) os = 'Linux';
  else if (ua.includes('Android')) os = 'Android';
  else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS';

  if (/Mobi|Android|iPhone/i.test(ua)) deviceType = 'mobile';
  else if (/iPad|Tablet/i.test(ua)) deviceType = 'tablet';

  return { browser, os, deviceType, userAgent: ua };
}

const CONTINENT_MAP: Record<string, string> = {
  AF: 'Africa', AN: 'Antarctica', AS: 'Asia', EU: 'Europe',
  NA: 'North America', OC: 'Oceania', SA: 'South America',
};

const COUNTRY_CONTINENT: Record<string, string> = {
  NG: 'Africa', GH: 'Africa', ZA: 'Africa', KE: 'Africa', EG: 'Africa',
  US: 'North America', CA: 'North America', MX: 'North America',
  GB: 'Europe', DE: 'Europe', FR: 'Europe',
  CN: 'Asia', IN: 'Asia', JP: 'Asia',
  AU: 'Oceania', NZ: 'Oceania',
  BR: 'South America', AR: 'South America',
};

async function fetchDetailedGeo(): Promise<DetailedGeo> {
  const empty: DetailedGeo = {
    ip: null, city: null, region: null, country: null,
    latitude: null, longitude: null, street_name: null,
    community_name: null, local_government: null,
    state_name: null, continent: null,
  };

  try {
    // ipapi.co supports HTTPS on free tier (ip-api.com does NOT support HTTPS free)
    const res = await fetch(
      'https://ipapi.co/json/',
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return empty;
    const data = await res.json();
    if (data.error) return empty;

    const continentCode = data.continent_code;
    const continent = CONTINENT_MAP[continentCode] || COUNTRY_CONTINENT[data.country_code] || null;

    return {
      ip: data.ip || null,
      city: data.city || null,
      region: data.region || null,
      country: data.country_name || null,
      latitude: data.latitude || null,
      longitude: data.longitude || null,
      street_name: data.postal || null,
      community_name: data.city || null,
      local_government: data.region || data.city || null,
      state_name: data.region || null,
      continent,
    };
  } catch {
    return empty;
  }
}

export async function createAdminSession(adminId: string): Promise<string | null> {
  const [geo, device] = await Promise.all([fetchDetailedGeo(), Promise.resolve(parseUserAgent())]);

  const supabase = await getSupabase();
  const { data, error } = await supabase.from('admin_sessions').insert({
    admin_id: adminId,
    ip_address: geo.ip,
    city: geo.city,
    region: geo.region,
    country: geo.country,
    latitude: geo.latitude,
    longitude: geo.longitude,
    street_name: geo.street_name,
    community_name: geo.community_name,
    local_government: geo.local_government,
    state_name: geo.state_name,
    continent: geo.continent,
    device_type: device.deviceType,
    browser: device.browser,
    os: device.os,
    user_agent: device.userAgent,
    is_active: true,
  } as any).select('id').single();

  if (error || !data) {
    console.error('Failed to create admin session:', error);
    return null;
  }

  const sessionId = (data as any).id;
  localStorage.setItem('strathmore_session_id', sessionId);
  return sessionId;
}

export async function endAdminSession() {
  const sessionId = localStorage.getItem('strathmore_session_id');
  if (sessionId) {
    const supabase = await getSupabase();
    await supabase.from('admin_sessions').update({
      logout_at: new Date().toISOString(),
      is_active: false,
    } as any).eq('id', sessionId);
  }
  localStorage.removeItem('strathmore_session_id');
}

export interface LogActivityParams {
  action_type: string;
  module: string;
  record_id?: string;
  record_table?: string;
  before_state?: Record<string, any>;
  after_state?: Record<string, any>;
  description: string;
}

export async function logSuperAdminActivity(params: LogActivityParams) {
  try {
    const supabase = await getSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const geo = await fetchDetailedGeo();
    const device = parseUserAgent();

    await supabase.from('admin_activity_logs').insert({
      admin_id: user.id,
      action_type: params.action_type,
      module: params.module,
      record_id: params.record_id || null,
      record_table: params.record_table || null,
      before_state: params.before_state || null,
      after_state: params.after_state || null,
      description: params.description,
      ip_address: geo.ip,
      device_info: { browser: device.browser, os: device.os, device_type: device.deviceType },
    } as any);
  } catch (err) {
    console.error('Failed to log activity:', err);
  }
}

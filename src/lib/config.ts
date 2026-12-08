export const localDemo = () =>
  process.env.LOCAL_DEMO === '1' && !process.env.VERCEL && !process.env.DATABASE_URL;
export function providerEnabled(key: string) {
  return process.env.FREE_PROVIDERS_CONFIRMED === '1' && Boolean(process.env[key]);
}
export const serpApiEnabled = () => Boolean(process.env.SERPAPI_API_KEY);
export const DEMO_WORKSPACE = '10000000-0000-4000-8000-000000000001';
export const OTHER_WORKSPACE = '10000000-0000-4000-8000-000000000002';
export const DEMO_USERS = {
  admin: '20000000-0000-4000-8000-000000000001',
  agent_operator: '20000000-0000-4000-8000-000000000002',
  viewer: '20000000-0000-4000-8000-000000000003',
};

// Stub: @supabase/realtime-js uses WebSocket natively in browsers
export default class SocketAdapter {
  endPoint: string;
  timeout: number;
  constructor(endPoint: string, _headers?: Record<string, string>) {
    this.endPoint = endPoint;
    this.timeout = 10000;
  }
}

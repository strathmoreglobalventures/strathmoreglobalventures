// Stub: presence adapter for browser environment
export default class PresenceAdapter {
  static syncState(currentState: any, newState: any, onJoin?: any, onLeave?: any) { return newState; }
  static syncDiff(state: any, diff: any, onJoin?: any, onLeave?: any) { return state; }
  static list(presences: any, chooser?: any) { return Object.values(presences || {}); }
}

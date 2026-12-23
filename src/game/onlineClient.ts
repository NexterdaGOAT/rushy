import {
  OnlineInputState,
  OnlineLobbyState,
  OnlineMatchSnapshot,
  OnlineRole,
  SetFormat,
  StageId,
} from './types';

export interface OnlineMatchStartPayload {
  roomCode: string;
  you: OnlineRole;
  p1CharId: string;
  p2CharId: string;
  stageId: StageId;
  p1Name: string;
  p2Name: string;
  setFormat?: SetFormat;
  p1SetWins?: number;
  p2SetWins?: number;
  gameNumber?: number;
}

export interface OnlineClientHandlers {
  onConnectionChange?: (connected: boolean) => void;
  onWelcome?: (info: { id: string; name: string }) => void;
  onPing?: (ms: number | null) => void;
  onQueueStatus?: (searching: boolean) => void;
  onLobbyState?: (state: OnlineLobbyState) => void;
  onMatchStart?: (payload: OnlineMatchStartPayload) => void;
  onRemoteInput?: (input: OnlineInputState) => void;
  onStateSync?: (snapshot: OnlineMatchSnapshot) => void;
  onOpponentLeft?: (wasInMatch: boolean) => void;
  onError?: (message: string) => void;
}

export class OnlineClient {
  private ws: WebSocket | null = null;
  private handlers: OnlineClientHandlers;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private manualClose = false;
  private connected = false;

  constructor(handlers: OnlineClientHandlers) {
    this.handlers = handlers;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public setHandlers(handlers: OnlineClientHandlers): void {
    this.handlers = handlers;
  }

  private resolveSocketUrl(): string | null {
    const custom = import.meta.env.VITE_WS_URL;
    if (typeof custom === 'string' && custom.trim()) {
      const trimmed = custom.trim();
      if (trimmed.startsWith('ws://') || trimmed.startsWith('wss://')) return trimmed;
      return null;
    }
    if (/\.github\.io$/i.test(window.location.hostname)) {
      return null;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${protocol}://${window.location.host}/ws`;
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const url = this.resolveSocketUrl();
    if (!url) {
      this.connected = false;
      this.handlers.onConnectionChange?.(false);
      this.handlers.onPing?.(null);
      this.handlers.onError?.(
        'Online multiplayer needs a running game server (GitHub Pages is static-only). Local Duel, Training Lab, and all 8 maps work here.',
      );
      return;
    }

    this.manualClose = false;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.connected = true;
        this.handlers.onConnectionChange?.(true);
        this.startPing();
      };

      ws.onmessage = (evt) => {
        this.handleMessage(evt.data);
      };

      ws.onclose = () => {
        this.connected = false;
        this.stopPing();
        this.handlers.onConnectionChange?.(false);
        this.handlers.onPing?.(null);
        this.ws = null;
        if (!this.manualClose) {
          this.scheduleReconnect();
        }
      };

      ws.onerror = () => {
        this.handlers.onError?.('Could not reach multiplayer server.');
      };
    } catch {
      this.connected = false;
      this.handlers.onConnectionChange?.(false);
      this.handlers.onError?.('WebSocket connection failed.');
    }
  }

  public disconnect(): void {
    this.manualClose = true;
    this.stopPing();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualClose) this.connect();
    }, 1800);
  }

  private startPing(): void {
    this.stopPing();
    const sendPing = () => {
      this.send({ type: 'ping', t: performance.now() });
    };
    sendPing();
    this.pingTimer = window.setInterval(sendPing, 3000);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private send(payload: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      // Ignore closed socket send errors
    }
  }

  private handleMessage(raw: unknown): void {
    if (typeof raw !== 'string') return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = typeof msg.type === 'string' ? msg.type : '';
    if (type === 'pong') {
      const sentAt = typeof msg.t === 'number' ? msg.t : 0;
      if (sentAt > 0) {
        const rtt = Math.max(1, Math.round(performance.now() - sentAt));
        this.handlers.onPing?.(rtt);
      }
      return;
    }
    if (type === 'welcome') {
      this.handlers.onWelcome?.({
        id: String(msg.id ?? ''),
        name: String(msg.name ?? 'Fighter'),
      });
      return;
    }
    if (type === 'queue_status') {
      this.handlers.onQueueStatus?.(Boolean(msg.searching));
      return;
    }
    if (type === 'lobby_state') {
      this.handlers.onLobbyState?.(msg as unknown as OnlineLobbyState);
      return;
    }
    if (type === 'match_start') {
      this.handlers.onMatchStart?.(msg as unknown as OnlineMatchStartPayload);
      return;
    }
    if (type === 'remote_input') {
      this.handlers.onRemoteInput?.(msg as unknown as OnlineInputState);
      return;
    }
    if (type === 'state_sync') {
      this.handlers.onStateSync?.(msg as unknown as OnlineMatchSnapshot);
      return;
    }
    if (type === 'opponent_left') {
      this.handlers.onOpponentLeft?.(Boolean(msg.wasInMatch));
      return;
    }
    if (type === 'error') {
      this.handlers.onError?.(typeof msg.message === 'string' ? msg.message : 'Online error');
    }
  }

  public setName(name: string): void {
    this.send({ type: 'set_name', name });
  }

  public createRoom(charId: string, stageId: StageId, name: string): void {
    this.connect();
    this.send({ type: 'create_room', charId, stageId, name });
  }

  public joinRoom(roomCode: string, charId: string, name: string): void {
    this.connect();
    this.send({ type: 'join_room', roomCode, charId, name });
  }

  public quickMatch(charId: string, name: string): void {
    this.connect();
    this.send({ type: 'quick_match', charId, name });
  }

  public cancelQueue(): void {
    this.send({ type: 'cancel_queue' });
  }

  public leaveRoom(): void {
    this.send({ type: 'leave_room' });
  }

  public selectChar(charId: string): void {
    this.send({ type: 'select_char', charId });
  }

  public selectStage(stageId: StageId): void {
    this.send({ type: 'select_stage', stageId });
  }

  public setFormat(format: SetFormat): void {
    this.send({ type: 'set_format', format });
  }

  public swapSides(): void {
    this.send({ type: 'swap_sides' });
  }

  public reportMatchResult(winner: 'p1' | 'p2'): void {
    this.send({ type: 'match_result', winner });
  }

  public setReady(ready: boolean): void {
    this.send({ type: 'set_ready', ready });
  }

  public rematchVote(): void {
    this.send({ type: 'rematch_vote' });
  }

  public returnToLobby(): void {
    this.send({ type: 'return_to_lobby' });
  }

  public sendInput(input: OnlineInputState): void {
    this.send({ type: 'input', ...input });
  }

  public sendStateSync(snapshot: OnlineMatchSnapshot): void {
    this.send({ type: 'state_sync', ...snapshot });
  }
}

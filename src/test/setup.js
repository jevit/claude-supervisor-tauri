import "@testing-library/jest-dom";

// Mock complet de l'API Tauri pour les tests frontend
// Simule window.__TAURI_INTERNALS__ et les modules @tauri-apps/api/*

const mockTerminals = new Map();
let terminalCounter = 0;

// Mock invoke — simule les commandes Tauri backend
const mockInvoke = vi.fn(async (cmd, args) => {
  switch (cmd) {
    case "spawn_terminal": {
      const id = `test-terminal-${++terminalCounter}`;
      mockTerminals.set(id, { ...args.opts, id, status: "running" });
      return { terminal_id: id };
    }
    case "write_terminal":
      return null;
    case "kill_terminal": {
      const id = args.terminalId;
      if (mockTerminals.has(id)) {
        mockTerminals.get(id).status = "killed";
      }
      return null;
    }
    case "kill_all_terminals": {
      let count = 0;
      for (const [, t] of mockTerminals) {
        if (t.status === "running") { t.status = "killed"; count++; }
      }
      return count;
    }
    case "resize_terminal":
      return null;
    case "rename_terminal":
      if (mockTerminals.has(args.terminalId)) {
        mockTerminals.get(args.terminalId).name = args.newName;
      }
      return null;
    case "get_file_activity":
      return [];
    case "get_git_status":
      return [];
    case "get_git_diff":
      return "";
    case "git_stage":
      return null;
    case "git_unstage":
      return null;
    case "git_commit":
      return "abc1234";
    case "git_branches":
      return [
        { name: "main", is_current: true, is_remote: false },
        { name: "feat/test", is_current: false, is_remote: false },
      ];
    case "git_log":
      return [
        { hash: "a1b2c3d", author: "Alice", date: "2026-03-28 10:00:00", message: "feat: add login" },
        { hash: "f4e5d6c", author: "Bob", date: "2026-03-27 09:00:00", message: "fix: typo" },
      ];
    case "git_create_branch":
      return null;
    case "git_switch_branch":
      return null;
    case "git_delete_branch":
      return null;
    case "list_terminals":
      return Array.from(mockTerminals.values());
    // Context
    case "context_get_all":
      return [];
    case "context_set":
      return null;
    case "context_delete":
      return true;
    case "context_get_history":
      return [];
    // Messages
    case "send_message":
      return { id: "msg-1", from_terminal: args?.fromTerminalId, to_terminal: args?.toTerminalId, content: args?.content, read: false, sent_at: new Date().toISOString() };
    case "get_messages":
      return [];
    case "mark_message_read":
      return true;
    case "broadcast_message":
      return { id: "msg-broadcast", from_terminal: args?.fromTerminalId, to_terminal: null, content: args?.content, read: false, sent_at: new Date().toISOString() };
    // Locks
    case "lock_file":
      return { path: args?.path, holder: args?.terminalId, acquired_at: new Date().toISOString() };
    case "unlock_file":
      return 1;
    case "list_locks":
      return [];
    case "get_conflicts":
      return [];
    // Squads
    case "create_squad":
      return { id: "squad-1", name: args?.name, tasks: [], created_at: new Date().toISOString() };
    case "list_squads":
      return [];
    case "get_squad":
      return null;
    case "delete_squad":
      return true;
    case "start_squad":
      return [];
    // Health
    case "add_health_check":
      return { id: "hc-1", name: args?.name, command: args?.command, cwd: args?.cwd, interval_secs: args?.intervalSecs, last_result: null };
    case "list_health_checks":
      return [];
    case "run_health_check":
      return { success: true, output: "ok", checked_at: new Date().toISOString() };
    case "delete_health_check":
      return true;
    // Timeline
    case "get_timeline":
      return [];
    // Persistence
    case "save_state":
      return null;
    case "load_state":
      return null;
    default:
      throw new Error(`Unknown command: ${cmd}`);
  }
});

// Registre des handlers d'événements — permet d'émettre des événements dans les tests
const eventHandlers = {};

// Mock listen — simule les événements Tauri avec registre
const mockListen = vi.fn(async (event, handler) => {
  eventHandlers[event] = handler;
  return () => { delete eventHandlers[event]; };
});

// Permet d'émettre un événement simulé depuis les tests
function emitMockEvent(event, payload) {
  eventHandlers[event]?.({ payload });
}

// Mock isTauri
const mockIsTauri = vi.fn(() => true);

// Injecter les mocks dans les modules
vi.mock("@tauri-apps/api/core", () => ({
  invoke: mockInvoke,
  isTauri: mockIsTauri,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: mockListen,
}));

// Mock xterm (pas de DOM canvas dans jsdom)
vi.mock("@xterm/xterm", () => ({
  Terminal: vi.fn().mockImplementation(() => ({
    cols: 80,
    rows: 24,
    loadAddon: vi.fn(),
    open: vi.fn(),
    write: vi.fn(),
    dispose: vi.fn(),
    focus: vi.fn(),
    attachCustomKeyEventHandler: vi.fn(),
    onData: vi.fn(),
    onResize: vi.fn(),
  })),
}));

vi.mock("@xterm/addon-fit", () => ({
  FitAddon: vi.fn().mockImplementation(() => ({
    fit: vi.fn(),
  })),
}));

vi.mock("@xterm/addon-web-links", () => ({
  WebLinksAddon: vi.fn().mockImplementation(() => ({})),
}));

vi.mock("@xterm/xterm/css/xterm.css", () => ({}));

// Mock ResizeObserver — appelle immédiatement le callback pour déclencher fit() + spawn
// jsdom ne fournit pas ResizeObserver nativement
class MockResizeObserver {
  constructor(callback) {
    this._callback = callback;
  }
  observe() {
    // Appeler le callback au prochain microtask pour simuler le browser
    Promise.resolve().then(() => this._callback());
  }
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", MockResizeObserver);

// Assurer que les éléments DOM ont des dimensions non-nulles dans les tests
// (nécessaire pour le guard clientWidth > 0 dans useTerminalLifecycle)
Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get() { return 800; } });
Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get() { return 600; } });

// Mock window.confirm — retourne true par défaut dans les tests
// Les tests qui ont besoin d'un comportement différent peuvent l'overrider localement
vi.stubGlobal("confirm", vi.fn(() => true));

// Reset entre les tests
beforeEach(() => {
  mockTerminals.clear();
  terminalCounter = 0;
  mockInvoke.mockClear();
  mockListen.mockClear();
  // Nettoyer les handlers d'événements
  Object.keys(eventHandlers).forEach((k) => delete eventHandlers[k]);
  // Réinitialiser le mock confirm
  window.confirm.mockReturnValue(true);
});

// Expose pour les tests
export { mockInvoke, mockListen, mockIsTauri, mockTerminals, emitMockEvent };

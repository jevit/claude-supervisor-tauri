import { describe, it, expect } from "vitest";
import { render, act } from "@testing-library/react";
import { TerminalBusProvider, useTerminalBus } from "../hooks/useTerminalBus.jsx";
import { emitMockEvent, mockInvoke } from "./setup.js";

// Composant de test qui enregistre un callback exit
function ExitConsumer({ terminalId, onExit }) {
  const { exitCallbacks } = useTerminalBus();
  exitCallbacks.current[terminalId] = onExit; // eslint-disable-line react-hooks/immutability -- test helper, mutation intentionnelle
  return null;
}

// Composant de test qui enregistre un callback et expose la ref du bus
function BusConsumer({ terminalId, onData }) {
  const { outputCallbacks, outputBuffers } = useTerminalBus();

  // Enregistrer le callback
  outputCallbacks.current[terminalId] = onData; // eslint-disable-line react-hooks/immutability -- test helper, mutation intentionnelle

  // Vider le buffer accumulé avant l'enregistrement
  const buffered = outputBuffers.current[terminalId];
  if (buffered?.length) {
    buffered.forEach((chunk) => onData(chunk));
    delete outputBuffers.current[terminalId]; // eslint-disable-line react-hooks/immutability -- test helper, mutation intentionnelle
  }

  return null;
}

function renderWithProvider(ui, onConflict) {
  return render(
    <TerminalBusProvider onConflict={onConflict}>{ui}</TerminalBusProvider>
  );
}

describe("useTerminalBus", () => {
  describe("routage des événements terminal:output", () => {
    it("appelle le callback enregistré quand un event terminal:output arrive", async () => {
      const received = [];
      renderWithProvider(
        <BusConsumer terminalId="test-id" onData={(d) => received.push(d)} />
      );

      await act(async () => {
        emitMockEvent("terminal:output", { terminal_id: "test-id", data: "hello" });
      });

      expect(received).toEqual(["hello"]);
    });

    it("ne pas appeler le callback d'un autre terminal", async () => {
      const receivedA = [];
      const receivedB = [];
      renderWithProvider(
        <>
          <BusConsumer terminalId="id-a" onData={(d) => receivedA.push(d)} />
          <BusConsumer terminalId="id-b" onData={(d) => receivedB.push(d)} />
        </>
      );

      await act(async () => {
        emitMockEvent("terminal:output", { terminal_id: "id-a", data: "pour-a" });
      });

      expect(receivedA).toEqual(["pour-a"]);
      expect(receivedB).toEqual([]);
    });
  });

  describe("événements terminal:exited", () => {
    it("appelle le callback exit enregistré quand un event terminal:exited arrive", async () => {
      let exited = false;
      render(
        <TerminalBusProvider>
          <ExitConsumer terminalId="exit-id" onExit={() => { exited = true; }} />
        </TerminalBusProvider>
      );

      await act(async () => {
        emitMockEvent("terminal:exited", { terminal_id: "exit-id", exit_code: null });
      });

      expect(exited).toBe(true);
    });

    it("n'appelle pas le callback exit d'un autre terminal", async () => {
      let exitedA = false;
      let exitedB = false;
      render(
        <TerminalBusProvider>
          <ExitConsumer terminalId="exit-a" onExit={() => { exitedA = true; }} />
          <ExitConsumer terminalId="exit-b" onExit={() => { exitedB = true; }} />
        </TerminalBusProvider>
      );

      await act(async () => {
        emitMockEvent("terminal:exited", { terminal_id: "exit-a", exit_code: 0 });
      });

      expect(exitedA).toBe(true);
      expect(exitedB).toBe(false);
    });
  });

  describe("conflits de fichiers file:conflict", () => {
    it("appelle onConflict avec le nombre de conflits retourné par get_conflicts", async () => {
      // Configurer get_conflicts pour retourner 2 conflits
      mockInvoke.mockImplementation(async (cmd) => {
        if (cmd === "get_conflicts") return [{ path: "/a.rs", holders: [] }, { path: "/b.rs", holders: [] }];
        return [];
      });

      let conflictCount = 0;
      render(
        <TerminalBusProvider onConflict={(n) => { conflictCount = n; }}>
          <div />
        </TerminalBusProvider>
      );

      await act(async () => {
        emitMockEvent("file:conflict", {});
      });

      // Attendre que la promesse get_conflicts se résolve
      await act(async () => {});

      expect(conflictCount).toBe(2);
    });
  });

  describe("buffering — données arrivées avant l'enregistrement du callback", () => {
    it("bufferise les données et les vide quand le callback est enregistré", async () => {
      // Émettre AVANT de rendre le consommateur
      let resolved = false;
      const { rerender } = render(
        <TerminalBusProvider>
          <div />
        </TerminalBusProvider>
      );

      await act(async () => {
        emitMockEvent("terminal:output", { terminal_id: "buf-id", data: "buffered-data" });
      });

      // Le buffer doit avoir été rempli — maintenant enregistrer le callback
      const received = [];
      rerender(
        <TerminalBusProvider>
          <BusConsumer terminalId="buf-id" onData={(d) => { received.push(d); resolved = true; }} />
        </TerminalBusProvider>
      );

      expect(resolved).toBe(true);
      expect(received).toContain("buffered-data");
    });
  });
});

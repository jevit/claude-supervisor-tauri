import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { invoke } from "@tauri-apps/api/core";
import { useTerminalBus } from "./useTerminalBus.jsx";
import { COLORS, TYPOGRAPHY } from "../tokens";
import { isWaitingForInput } from "../utils/waitingPatterns";

// Sparkline: 12 buckets de 5s (60s total)
const SPARKLINE_BUCKETS = 12;
const SPARKLINE_BUCKET_MS = 5000;
const TAIL_MAX = 300;

/**
 * useTerminalLifecycle — hook custom qui encapsule le cycle de vie PTY complet.
 *
 * Gere : spawn, output, exit, resize, sparkline, idle/waiting detection, file activities,
 * rename callback, cleanup.
 *
 * Params:
 *   reactKey  - cle React stable du terminal
 *   name      - nom initial du terminal
 *   directory - repertoire de travail
 *   command   - commande a executer (ou null)
 *
 * Retourne:
 *   containerRef   - ref a attacher au div container du terminal xterm
 *   termRef        - ref vers l'instance Terminal xterm
 *   terminalIdRef  - ref vers l'ID backend
 *   activityStatus - "spawning" | "running" | "idle" | "waiting" | "exited"
 *   displayName    - nom affiche (peut changer via rename)
 *   setDisplayName - setter pour le nom affiche
 *   shortId        - 8 premiers caracteres de l'ID backend
 *   sparkBuckets   - tableau de 12 valeurs pour le sparkline
 *   fileActivities - liste des activites fichier recentes
 *   quickReplyOpen - boolean, overlay de reponse rapide ouvert
 *   setQuickReplyOpen - setter pour l'overlay
 *   killedRef      - ref flag pour eviter double kill
 */
export function useTerminalLifecycle({ reactKey, name, directory, command }) {
  const { outputCallbacks, exitCallbacks, outputBuffers, fileActivityCallbacks, renamedCallbacks } = useTerminalBus();

  const containerRef = useRef(null);
  const termRef = useRef(null);
  const terminalIdRef = useRef(null);

  const [activityStatus, setActivityStatus] = useState("spawning");
  const activityStatusRef = useRef("spawning");
  const lastOutputRef = useRef(null);
  const idleTimerRef = useRef(null);
  const outputTailRef = useRef("");

  // Sparkline
  const sparkBucketsRef = useRef(Array(SPARKLINE_BUCKETS).fill(0));
  const [sparkBuckets, setSparkBuckets] = useState(Array(SPARKLINE_BUCKETS).fill(0));

  const [displayName, setDisplayName] = useState(name);
  const [fileActivities, setFileActivities] = useState([]);

  const [quickReplyOpen, setQuickReplyOpen] = useState(false);
  const quickReplyOpenRef = useRef(false);

  const killedRef = useRef(false);
  const [shortId, setShortId] = useState("...");

  // Sync refs with state
  useEffect(() => {
    quickReplyOpenRef.current = quickReplyOpen;
  }, [quickReplyOpen]);

  useEffect(() => {
    activityStatusRef.current = activityStatus;
  }, [activityStatus]);

  useEffect(() => {
    setDisplayName(name);
  }, [name]);

  // Sparkline — shift buckets every 5s (ne re-render que si activité réelle)
  useEffect(() => {
    const id = setInterval(() => {
      const prev = sparkBucketsRef.current;
      const next = [...prev.slice(1), 0];
      sparkBucketsRef.current = next;
      // Éviter un re-render inutile si tous les buckets sont à 0
      if (next.some((v) => v > 0) || prev[0] > 0) {
        setSparkBuckets(next);
      }
    }, SPARKLINE_BUCKET_MS);
    return () => clearInterval(id);
  }, []);

  function resetIdleTimer() {
    lastOutputRef.current = Date.now();
    setActivityStatus("running");
    clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => {
      if (lastOutputRef.current !== null) {
        setActivityStatus("idle");
      }
    }, 5000);
  }

  // Main lifecycle effect — spawn PTY, register callbacks, cleanup
  useEffect(() => {
    const term = new Terminal({
      theme: {
        background: COLORS.termBg,
        foreground: COLORS.termFg,
        cursor: COLORS.termCursor,
        selectionBackground: COLORS.termSelection,
        black: "#1a1a2e",
        brightBlack: "#555577",
        red: "#ff5555",
        brightRed: "#ff7070",
        green: "#50fa7b",
        brightGreen: "#69ff94",
        yellow: "#f1fa8c",
        brightYellow: "#ffffa5",
        blue: "#7c83fd",
        brightBlue: "#a0a8ff",
        magenta: "#ff79c6",
        brightMagenta: "#ff92df",
        cyan: "#8be9fd",
        brightCyan: "#a4ffff",
        white: "#f8f8f2",
        brightWhite: "#ffffff",
      },
      fontFamily: TYPOGRAPHY.fontMono,
      fontSize: 13,
      lineHeight: TYPOGRAPHY.lineHeightTerminal,
      cursorBlink: true,
      scrollback: 5000,
    });

    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    term.open(containerRef.current);
    // NE PAS appeler fit.fit() ici — le conteneur n'a pas encore ses dimensions finales.
    // Le fit + spawn seront déclenchés par le ResizeObserver ci-dessous.
    termRef.current = term;

    // Intercept "/" to open quick-reply overlay only when terminal is waiting
    term.attachCustomKeyEventHandler((ev) => {
      if (ev.type === "keydown" && ev.key === "/" && !quickReplyOpenRef.current
          && activityStatusRef.current === "waiting") {
        setQuickReplyOpen(true);
        return false;
      }
      if (ev.type === "keydown" && ev.key === "Escape" && quickReplyOpenRef.current) {
        setQuickReplyOpen(false);
        return false;
      }
      return true;
    });

    // Flag pour ne spawner qu'une seule fois (au premier fit réussi)
    let spawnedOnce = false;

    function doSpawn() {
      if (spawnedOnce) return;
      // Guard : ne pas spawner si le conteneur est invisible (display:none, dimensions 0)
      const el = containerRef.current;
      if (!el || el.clientWidth === 0 || el.clientHeight === 0) return;
      spawnedOnce = true;

      const { cols, rows } = term;
      invoke("spawn_terminal", {
        opts: {
          name,
          directory: directory || "C:\\",
          command: command || null,
          cols,
          rows,
        },
      }).then(onSpawnSuccess).catch(onSpawnError);
    }

    // Resize observer — debounce 16ms + déclenche le premier spawn
    let resizeTimer = null;
    const ro = new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const el = containerRef.current;
        if (!el || el.clientWidth === 0 || el.clientHeight === 0) return;
        try { fit.fit(); } catch {}
        // Premier fit réussi → spawner le PTY avec les bonnes dimensions
        if (!spawnedOnce) doSpawn();
      }, 16);
    });
    ro.observe(containerRef.current);

    // Fallback : si le ResizeObserver ne se déclenche pas dans 200ms (cas rare),
    // tenter un fit + spawn manuellement
    const fallbackTimer = setTimeout(() => {
      if (!spawnedOnce) {
        try { fit.fit(); } catch {}
        doSpawn();
      }
    }, 200);

    function onSpawnSuccess(result) {
      const id = result.terminal_id;
      terminalIdRef.current = id;
      setShortId(id.slice(0, 8));
      setActivityStatus("running");

      // Register callbacks with backend ID
      outputCallbacks.current[id] = (data) => {
        term.write(data);
        sparkBucketsRef.current[SPARKLINE_BUCKETS - 1] += data.length;
        outputTailRef.current = (outputTailRef.current + data).slice(-TAIL_MAX);
        if (isWaitingForInput(outputTailRef.current)) {
          clearTimeout(idleTimerRef.current);
          lastOutputRef.current = Date.now();
          setActivityStatus("waiting");
        } else {
          resetIdleTimer();
        }
      };
      exitCallbacks.current[id] = () => {
        clearTimeout(idleTimerRef.current);
        lastOutputRef.current = null;
        setActivityStatus("exited");
        term.write("\r\n\x1b[31m[Terminal termine]\x1b[0m\r\n");
      };

      // Flush buffered output
      const buffered = outputBuffers.current[id];
      if (buffered?.length) {
        buffered.forEach((chunk) => term.write(chunk));
        delete outputBuffers.current[id];
      }

      term.focus();

      // Renamed callback
      renamedCallbacks.current[id] = (newName) => {
        setDisplayName(newName);
      };

      if (fileActivityCallbacks) {
        fileActivityCallbacks.current[id] = (path, operation) => {
          setFileActivities((prev) => [
            { id: crypto.randomUUID(), path, operation },
            ...prev.slice(0, 9),
          ]);
        };
      }
    }

    function onSpawnError(err) {
      console.error("spawn_terminal failed:", err);
      setActivityStatus("exited");
      term.write(`\r\n\x1b[31m[Erreur spawn: ${err}]\x1b[0m\r\n`);
    }

    // Forward keyboard input to PTY
    term.onData((data) => {
      if (terminalIdRef.current) {
        invoke("write_terminal", { terminalId: terminalIdRef.current, data }).catch(console.error);
      }
    });

    // Resize PTY when xterm resizes
    term.onResize(({ cols, rows }) => {
      if (terminalIdRef.current) {
        invoke("resize_terminal", { terminalId: terminalIdRef.current, cols, rows }).catch(console.error);
      }
    });

    // Capturer les refs pour le cleanup — évite le warning exhaustive-deps sur .current
    const outputCbs = outputCallbacks.current;
    const exitCbs = exitCallbacks.current;
    const renamedCbs = renamedCallbacks.current;
    const fileActivityCbs = fileActivityCallbacks?.current;

    return () => {
      clearTimeout(idleTimerRef.current);
      clearTimeout(resizeTimer);
      clearTimeout(fallbackTimer);
      ro.disconnect();
      if (terminalIdRef.current) {
        if (!killedRef.current) {
          killedRef.current = true;
          invoke("kill_terminal", { terminalId: terminalIdRef.current }).catch(() => {});
        }
        delete outputCbs[terminalIdRef.current];
        delete exitCbs[terminalIdRef.current];
        delete renamedCbs[terminalIdRef.current];
        if (fileActivityCbs) {
          delete fileActivityCbs[terminalIdRef.current];
        }
      }
      term.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- effet lifecycle lié à reactKey uniquement, les autres deps sont des refs stables
  }, [reactKey]);

  return {
    containerRef,
    termRef,
    terminalIdRef,
    activityStatus,
    displayName,
    setDisplayName,
    shortId,
    sparkBuckets,
    fileActivities,
    quickReplyOpen,
    setQuickReplyOpen,
    killedRef,
  };
}

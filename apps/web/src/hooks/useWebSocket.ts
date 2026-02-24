"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { io, type Socket } from "socket.io-client";

// ─── Types ───────────────────────────────────────────────────────────────────

export type ConnectionStatus = "connecting" | "connected" | "disconnected" | "error";

export interface WebSocketMessage<T = unknown> {
  event: string;
  data: T;
  timestamp: string;
  correlationId?: string;
}

interface UseWebSocketOptions {
  /** WebSocket server URL (defaults to NEXT_PUBLIC_WS_URL) */
  url?: string;
  /** Auto-connect on mount (default: true) */
  autoConnect?: boolean;
  /** Namespace for socket.io (e.g., "/vcfo", "/gst") */
  namespace?: string;
  /** Auth token to send on connection */
  authToken?: string;
  /** Rooms/channels to join on connect */
  rooms?: string[];
  /** Reconnection attempts before giving up */
  maxRetries?: number;
  /** Reconnection delay in ms */
  retryDelay?: number;
  /** Callback when connection status changes */
  onStatusChange?: (status: ConnectionStatus) => void;
}

interface UseWebSocketReturn<T> {
  /** Current connection status */
  status: ConnectionStatus;
  /** Latest received data */
  data: T | null;
  /** All messages received since connection */
  messages: WebSocketMessage<T>[];
  /** Send a message to the server */
  send: (event: string, payload: unknown) => void;
  /** Subscribe to a specific event */
  subscribe: (event: string, handler: (data: T) => void) => () => void;
  /** Manually connect */
  connect: () => void;
  /** Manually disconnect */
  disconnect: () => void;
  /** Underlying socket instance (for advanced usage) */
  socket: Socket | null;
}

// ─── Hook Implementation ─────────────────────────────────────────────────────

export function useWebSocket<T = unknown>(
  options: UseWebSocketOptions = {}
): UseWebSocketReturn<T> {
  const {
    url = process.env['NEXT_PUBLIC_WS_URL'] || "http://localhost:4000",
    autoConnect = true,
    namespace = "/",
    authToken,
    rooms = [],
    maxRetries = 5,
    retryDelay = 2000,
    onStatusChange,
  } = options;

  const socketRef = useRef<Socket | null>(null);
  const retriesRef = useRef(0);
  const subscribersRef = useRef<Map<string, Set<(data: T) => void>>>(new Map());

  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [data, setData] = useState<T | null>(null);
  const [messages, setMessages] = useState<WebSocketMessage<T>[]>([]);

  // Update status with callback notification
  const updateStatus = useCallback(
    (newStatus: ConnectionStatus) => {
      setStatus(newStatus);
      onStatusChange?.(newStatus);
    },
    [onStatusChange]
  );

  // Connect to WebSocket
  const connect = useCallback(() => {
    if (socketRef.current?.connected) return;

    updateStatus("connecting");

    const fullUrl = namespace === "/" ? url : `${url}${namespace}`;

    const socket = io(fullUrl, {
      auth: authToken ? { token: authToken } : undefined,
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: maxRetries,
      reconnectionDelay: retryDelay,
      reconnectionDelayMax: retryDelay * 4,
      timeout: 10000,
    });

    socket.on("connect", () => {
      retriesRef.current = 0;
      updateStatus("connected");

      // Join requested rooms
      if (rooms.length > 0) {
        socket.emit("join", { rooms });
      }
    });

    socket.on("disconnect", (reason) => {
      if (reason === "io server disconnect") {
        // Server forced disconnect -- do not auto-reconnect
        updateStatus("disconnected");
      } else {
        updateStatus("connecting");
      }
    });

    socket.on("connect_error", () => {
      retriesRef.current++;
      if (retriesRef.current >= maxRetries) {
        updateStatus("error");
      }
    });

    // Generic data event handler
    socket.onAny((event: string, payload: T) => {
      // Skip internal socket.io events
      if (event.startsWith("connect") || event === "disconnect") return;

      const message: WebSocketMessage<T> = {
        event,
        data: payload,
        timestamp: new Date().toISOString(),
      };

      setData(payload);
      setMessages((prev) => [...prev.slice(-99), message]); // Keep last 100

      // Notify subscribers for this event
      const handlers = subscribersRef.current.get(event);
      if (handlers) {
        handlers.forEach((handler) => handler(payload));
      }
    });

    socketRef.current = socket;
  }, [url, namespace, authToken, rooms, maxRetries, retryDelay, updateStatus]);

  // Disconnect from WebSocket
  const disconnect = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.removeAllListeners();
      socketRef.current.disconnect();
      socketRef.current = null;
      updateStatus("disconnected");
    }
  }, [updateStatus]);

  // Send a message
  const send = useCallback((event: string, payload: unknown) => {
    if (socketRef.current?.connected) {
      socketRef.current.emit(event, payload);
    } else {
      console.warn("[Axiom WS] Cannot send - socket not connected");
    }
  }, []);

  // Subscribe to a specific event
  const subscribe = useCallback((event: string, handler: (data: T) => void) => {
    if (!subscribersRef.current.has(event)) {
      subscribersRef.current.set(event, new Set());
    }
    subscribersRef.current.get(event)!.add(handler);

    // Return unsubscribe function
    return () => {
      const handlers = subscribersRef.current.get(event);
      if (handlers) {
        handlers.delete(handler);
        if (handlers.size === 0) {
          subscribersRef.current.delete(event);
        }
      }
    };
  }, []);

  // Auto-connect on mount
  useEffect(() => {
    if (autoConnect) {
      connect();
    }

    return () => {
      disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoConnect]);

  return {
    status,
    data,
    messages,
    send,
    subscribe,
    connect,
    disconnect,
    socket: socketRef.current,
  };
}

/**
 * Convenience hook for subscribing to a single WebSocket event with typed data.
 */
export function useWebSocketEvent<T>(
  namespace: string,
  event: string,
  handler: (data: T) => void,
  options?: Omit<UseWebSocketOptions, "namespace">
): { status: ConnectionStatus } {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  const { status, subscribe } = useWebSocket<T>({
    ...options,
    namespace,
  });

  useEffect(() => {
    const unsubscribe = subscribe(event, (data: T) => {
      handlerRef.current(data);
    });
    return unsubscribe;
  }, [event, subscribe]);

  return { status };
}

export default useWebSocket;

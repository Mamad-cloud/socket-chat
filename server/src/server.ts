// server/src/server.ts
import dotenv from 'dotenv';
dotenv.config();

import fs from 'fs';
import path from 'path';
import http from 'http';
import express from 'express';
import { Server as IOServer } from 'socket.io';
import net from 'net';
import { Socket } from 'net';

const HTTP_PORT = Number(process.env.HTTP_PORT ?? 3000);
const TCP_PORT = Number(process.env.TCP_PORT ?? 9000);
const HOST = process.env.HOST ?? '0.0.0.0';

const app = express();
const httpServer = http.createServer(app);

// If you're developing with Vite (client dev server on 5173), allow CORS there.
// In production, clients will normally connect to same origin, so this is OK.
const io = new IOServer(httpServer, {
  cors: {
    origin: process.env.SOCKET_CORS_ORIGIN ?? 'http://localhost:5173',
    methods: ['GET', 'POST'],
    credentials: true
  }
});

// Serve built client only if it exists (production case)
// clientDist path relative to server workspace (adjust if your repo layout differs)
const clientDist = path.resolve(__dirname, '..', '..', 'client', 'dist');

if (fs.existsSync(clientDist)) {
  console.log('[HTTP] serving static client from', clientDist);
  app.use(express.static(clientDist));
  // SPA fallback (use middleware instead of app.get('*') to avoid path-to-regexp issues)
  app.use((req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
} else {
  console.log('[HTTP] client/dist not found — assuming dev mode with Vite running separately.');
  // You can add a small helpful route for browsers pointing to Vite server:
  app.get('/', (_req, res) => {
    res.send(
      `<html><body>
        <h3>Dev server</h3>
        <p>Vite dev server likely running. Open the client at <a href="http://localhost:5173">http://localhost:5173</a></p>
      </body></html>`
    );
  });
}

type DeviceSocket = Socket & { deviceId?: string };
const devices = new Map<string, DeviceSocket>();

// TCP server for MCUs (newline-delimited JSON)
const tcpServer = net.createServer((sock: DeviceSocket) => {
  console.log('[TCP] MCU connected', `${sock.remoteAddress}:${sock.remotePort}`);

  let buffer = '';
  sock.on('data', (chunk) => {
    buffer += chunk.toString();
    let idx: number;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (!sock.deviceId && msg.device_id) {
          sock.deviceId = msg.device_id;
          devices.set(msg.device_id, sock);
          console.log('[TCP] registered device', msg.device_id);
          io.emit('device-connected', { device_id: msg.device_id });
        }
        io.emit('sensor-data', msg);
      } catch (err) {
        console.warn('[TCP] invalid JSON:', line);
      }
    }
  });

  sock.on('close', () => {
    if (sock.deviceId) {
      devices.delete(sock.deviceId);
      console.log('[TCP] device disconnected', sock.deviceId);
      io.emit('device-disconnect', { device_id: sock.deviceId });
    } else {
      console.log('[TCP] unnamed connection closed');
    }
  });

  sock.on('error', (err) => console.error('[TCP] socket error', (err as Error).message));
});

tcpServer.listen(TCP_PORT, HOST, () => console.log(`[TCP] listening on ${HOST}:${TCP_PORT}`));

// Socket.IO for browser dashboards
io.on('connection', (socket) => {
  console.log('[IO] client connected', socket.id);

  socket.on('chat-message', (payload) => io.emit('chat-message', payload));

  socket.on('send-cmd', (data: { device_id: string; cmdObj: any }) => {
    const { device_id, cmdObj } = data;
    const dsock = devices.get(device_id);
    if (!dsock) {
      socket.emit('cmd-result', { ok: false, error: 'device_not_connected', device_id });
      return;
    }
    try {
      dsock.write(JSON.stringify(cmdObj) + '\n');
      socket.emit('cmd-result', { ok: true });
    } catch (err: any) {
      socket.emit('cmd-result', { ok: false, error: err.message });
    }
  });

  socket.on('disconnect', () => console.log('[IO] client disconnected', socket.id));
});

httpServer.listen(HTTP_PORT, () => console.log(`[HTTP] server listening on http://0.0.0.0:${HTTP_PORT}`));

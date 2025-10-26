import './style.css';
// client/src/main.ts (top)
import { io } from 'socket.io-client';

// Read server URL from Vite env; when empty, io() uses current origin (production).
const serverUrl = (import.meta.env.VITE_SERVER_URL ?? '').trim();
const socket = serverUrl ? io(serverUrl) : io();


type ChatMessage = { user: string; text: string; ts: string };
type DeviceMessage = { device_id: string; ts?: string; seq?: number; sensors?: Record<string, number | string>;[k: string]: any };
type CmdResult = { ok: boolean; error?: string; device_id?: string };

// const socket = io(); // connect to same origin

const app = document.getElementById('app')!;
app.innerHTML = `
  <header class="header"><h1>MCU Monitor — Chat & Device Stream</h1></header>
  <main class="grid">
    <section class="panel">
      <h2>Chat</h2>
      <div class="chat-controls">
        <input id="username" placeholder="your name" value="operator-1" />
        <input id="message" placeholder="type a message and press Enter or Send" />
        <button id="sendMsg">Send</button>
      </div>
      <div id="chatLog" class="log"></div>
    </section>

    <section class="panel">
      <h2>MCU Stream & Commands</h2>
      <div class="row">
        <label>Device ID:
          <input id="deviceId" value="boiler-01" />
        </label>
        <button id="sendCmd">Send toggle_pump</button>
      </div>
      <div class="subpanels">
        <div class="subpanel">
          <h3>Incoming sensor messages</h3>
          <div id="sensorLog" class="log"></div>
        </div>
        <div class="subpanel">
          <h3>Outgoing command log</h3>
          <div id="cmdLog" class="log"></div>
        </div>
      </div>
    </section>
  </main>
`;

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const addPre = (containerId: string, obj: any) => {
  const cont = $(containerId);
  const pre = document.createElement('pre');
  pre.textContent = JSON.stringify(obj, null, 2);
  cont.prepend(pre);
  if (cont.children.length > 200) cont.removeChild(cont.lastElementChild!);
};

const inputUser = document.querySelector<HTMLInputElement>('#username')!;
const inputMsg = document.querySelector<HTMLInputElement>('#message')!;
const btnSend = document.querySelector<HTMLButtonElement>('#sendMsg')!;
const btnCmd = document.querySelector<HTMLButtonElement>('#sendCmd')!;
const inputDevice = document.querySelector<HTMLInputElement>('#deviceId')!;

socket.on('connect', () => addPre('chatLog', { info: 'connected', id: socket.id, ts: new Date().toISOString() }));
socket.on('chat-message', (m: ChatMessage) => addPre('chatLog', m));
socket.on('sensor-data', (m: DeviceMessage) => addPre('sensorLog', m));
socket.on('device-connected', (d: { device_id: string }) => addPre('sensorLog', { info: 'device-connected', ...d }));
socket.on('device-disconnect', (d: { device_id: string }) => addPre('sensorLog', { info: 'device-disconnect', ...d }));
socket.on('cmd-result', (r: CmdResult) => addPre('cmdLog', { incoming_cmd_result: r, ts: new Date().toISOString() }));

const sendChat = () => {
  const user = inputUser.value.trim() || 'anon';
  const text = inputMsg.value.trim();
  if (!text) return;
  const payload: ChatMessage = { user, text, ts: new Date().toISOString() };
  socket.emit('chat-message', payload);
  inputMsg.value = '';
  addPre('chatLog', payload);
};

btnSend.addEventListener('click', sendChat);
inputMsg.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendChat(); });

btnCmd.addEventListener('click', () => {
  const device_id = inputDevice.value.trim();
  if (!device_id) { addPre('cmdLog', { error: 'device_id required' }); return; }
  const cmd = { cmd: 'toggle_pump', args: { duration: 5 }, req_id: String(Date.now()) };
  socket.emit('send-cmd', { device_id, cmdObj: cmd });
  addPre('cmdLog', { outgoing: { device_id, cmd }, ts: new Date().toISOString() });
});

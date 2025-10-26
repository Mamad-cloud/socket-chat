import net from 'net';
import dotenv from 'dotenv';
dotenv.config({ path: './server/.env' });

const DEVICE_ID = process.env.SIM_DEVICE_ID ?? 'boiler-01';
const SERVER_HOST = process.env.SIM_SERVER_HOST ?? '127.0.0.1';
const SERVER_PORT = Number(process.env.TCP_PORT ?? 9000);

const client = new net.Socket();
client.connect(SERVER_PORT, SERVER_HOST, () => {
  console.log('MCU-sim connected as', DEVICE_ID);
  client.write(JSON.stringify({ device_id: DEVICE_ID, ts: new Date().toISOString(), info: 'sim-hello' }) + '\n');
});

let buffer = '';
client.on('data', (data) => {
  buffer += data.toString();
  let idx: number;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    try {
      const msg = JSON.parse(line);
      console.log('CMD recv:', msg);
      if (msg.req_id) client.write(JSON.stringify({ device_id: DEVICE_ID, ack: msg.req_id, ts: new Date().toISOString() }) + '\n');
    } catch (e) {
      console.log('raw:', line);
    }
  }
});

client.on('close', () => console.log('MCU-sim disconnected'));
client.on('error', (err) => console.error('MCU-sim error', (err as Error).message));

setInterval(() => {
  const payload = {
    device_id: DEVICE_ID,
    ts: new Date().toISOString(),
    seq: Math.floor(Math.random() * 100000),
    sensors: { temp: Number((70 + Math.random() * 20).toFixed(2)), pressure: Number((1.0 + Math.random() * 0.5).toFixed(3)) }
  };
  client.write(JSON.stringify(payload) + '\n');
}, 3000);

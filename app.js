import express from "express";
import cors from "cors";
import path from "node:path";
import http from "http";
import { fileURLToPath } from "node:url";
import { Zalo } from "./zca-js/zalo.js";
import { LoginQRCallbackEventType } from "./zca-js/apis/loginQR.js";
import { Server } from "socket.io";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));
app.use('/assets', express.static('assets'));

const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: true, credentials: true }
});


let api = null;

io.on("connection", (socket) => {
    console.log('client connected>>', socket.id);

    socket.on("send-message", (data) => {
        const dataSend = {
            message: data.message,
            uidFrom: data.roomId.split("-")[1]
        };
        handleSendMessage(api, dataSend);
    });

    socket.on("join-room", (roomId) => {
        console.log('join room>>', roomId, ' socket id ', socket.id);
        socket.join(roomId);
    })

});

// Sessions
const sessions = new Map();

function getOrCreateSession(id) {
    let s = sessions.get(id);
    if (!s) {
        s = { id, zalo: new Zalo({ logging: true }), api: null, sseClients: new Set() };
        sessions.set(id, s);
    }
    return s;
}

function sseSend(res, event, data) {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function handleSendMessage(api, data) {
    api.sendMessage(data.message, data.uidFrom);
}


// Start/attach SSE for a specific session
app.get("/api/:sessionId/login-qr", async (req, res) => {
    const sessionId = req.params.sessionId || "default";
    const session = getOrCreateSession(sessionId);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    session.sseClients.add(res);
    const send = (event, data) => sseSend(res, event, data);

    try {
        api = await session.zalo.loginQR(
            { qrPath: path.join(__dirname, "../public/qr.png") },
            (evt) => {
                switch (evt.type) {
                    case LoginQRCallbackEventType.QRCodeGenerated: {
                        send("qr", { imageBase64: evt.data.image });
                        break;
                    }
                    case LoginQRCallbackEventType.QRCodeScanned: {
                        send("scanned", evt.data);
                        break;
                    }
                    case LoginQRCallbackEventType.QRCodeDeclined: {
                        send("declined", evt.data);
                        break;
                    }
                    case LoginQRCallbackEventType.QRCodeExpired: {
                        send("expired", {});
                        break;
                    }
                    case LoginQRCallbackEventType.GotLoginInfo: {
                        console.log(evt);
                        send("gotLoginInfo", evt.data);
                        break;
                    }
                }
            },
        );
        session.api = api;
        send("loggedIn", { sessionId });

        api.listener.on("message", (message) => {
            console.log(message);
            const roomId = `${sessionId}-${message.data.uidFrom}`;
            /* for (const client of session.sseClients) sseSend(client, "message", { sessionId, message }); */
            io.emit("update-account-item", { roomId: `${sessionId}-${message.data.uidFrom}`, message: message });
            io.to(roomId).emit("listen-message-room", { roomId: `${sessionId}-${message.data.uidFrom}`, message: message });
        });
        api.listener.on("reaction", (reaction) => {
            console.log('tha icon');
            for (const client of session.sseClients) sseSend(client, "reaction", { sessionId, reaction });
        });
        api.listener.on("undo", (undo) => {
            console.log('thu hồi');
            for (const client of session.sseClients) sseSend(client, "undo", { sessionId, undo });
        });
        api.listener.on("group_event", (evt) => {
            console.log('event');
            for (const client of session.sseClients) sseSend(client, "group_event", { sessionId, event: evt });
        });
        api.listener.start();
    } catch (err) {
        send("error", { message: err?.message ?? String(err) });
        res.end();
    }
});


// List sessions
app.get("/api/sessions", (_req, res) => {
    res.json({ sessions: Array.from(sessions.values()).map((s) => ({ id: s.id, loggedIn: Boolean(s.api) })) });
});

// Stop and remove session
app.post("/api/:sessionId/stop", async (req, res) => {
    const sessionId = req.params.sessionId;
    const s = sessions.get(sessionId);
    if (s?.api) {
        try { s.api.listener.stop?.(); } catch { }
    }
    for (const client of s?.sseClients ?? []) {
        try { client.end(); } catch { }
    }
    sessions.delete(sessionId);
    res.json({ ok: true });
});

app.get("/", (_req, res) => {
    res.sendFile(path.join(__dirname, "./view/pages/login.html"));
});

const port = process.env.PORT ? Number(process.env.PORT) : 3000;

server.listen(port, () => {
    console.log(`Server listening on http://localhost:${port}`);
});



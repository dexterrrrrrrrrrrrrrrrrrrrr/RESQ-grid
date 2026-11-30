import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api } from '../lib/api';
import { Button } from './ui/button';
interface Signal {
  type: 'offer' | 'answer' | 'candidate';
  payload: RTCSessionDescriptionInit & RTCIceCandidateInit;
}
export function ConsultationPanel({ incidentId }: { incidentId: string }) {
  const generation = useRef(0);
  const local = useRef<HTMLVideoElement>(null);
  const remote = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const peer = useRef<RTCPeerConnection | null>(null);
  const socket = useRef<Socket | null>(null);
  const call = useRef('');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const candidates = useRef<RTCIceCandidateInit[]>([]);
  const initiator = useRef(false);
  const makingOffer = useRef(false);
  const [status, setStatus] = useState('Not connected');
  const [error, setError] = useState('');
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mic, setMic] = useState(true);
  const [camera, setCamera] = useState(true);
  const [audioOnly, setAudioOnly] = useState(false);
  const [relay, setRelay] = useState(false);
  const [quality, setQuality] = useState('');
  function cleanup() {
    generation.current++;
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    peer.current?.close();
    peer.current = null;
    socket.current?.disconnect();
    socket.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (local.current) local.current.srcObject = null;
    if (remote.current) remote.current.srcObject = null;
    candidates.current = [];
  }
  useEffect(() => () => cleanup(), [incidentId]);
  async function join() {
    cleanup();
    const attempt = generation.current;
    setBusy(true);
    setError('');
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
        throw new Error(
          'Video and microphone require HTTPS or localhost in a browser with media permissions. Open RESQ Grid directly in your browser.',
        );
      const config = await api<{
        iceServers: RTCIceServer[];
        relayConfigured: boolean;
      }>('/rtc/config');
      if (attempt !== generation.current) return;
      setRelay(config.relayConfigured);
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: audioOnly
          ? false
          : {
              width: { ideal: 640 },
              height: { ideal: 360 },
              frameRate: { ideal: 20, max: 24 },
            },
      });
      if (attempt !== generation.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      if (local.current) local.current.srcObject = media;
      setCamera(!audioOnly);
      setMic(true);
      const response = await api<{ id: string }>(
        `/incidents/${incidentId}/call`,
        { method: 'POST', body: '{}' },
      );
      if (attempt !== generation.current) return;
      call.current = response.id;
      const pc = new RTCPeerConnection({ iceServers: config.iceServers });
      peer.current = pc;
      for (const track of media.getTracks()) pc.addTrack(track, media);
      const connection = io({ path: '/api/socket.io', withCredentials: true });
      socket.current = connection;
      const signal = (type: string, payload: unknown) =>
        connection.emit(
          'rtc:signal',
          { callId: call.current, type, payload },
          (ack: { ok: boolean; message?: string }) => {
            if (!ack.ok) setError(ack.message ?? 'Signaling failed.');
          },
        );
      pc.onicecandidate = (e) => {
        if (e.candidate) signal('candidate', e.candidate.toJSON());
      };
      pc.ontrack = (e) => {
        if (remote.current) {
          remote.current.srcObject = e.streams[0] ?? new MediaStream([e.track]);
          void remote.current
            .play()
            .catch(() =>
              setError(
                'Use the remote video play control to hear the consultation.',
              ),
            );
        }
      };
      pc.onconnectionstatechange = () => {
        setStatus(
          pc.connectionState === 'connected'
            ? 'Connected'
            : pc.connectionState === 'failed'
              ? 'Connection failed. Rejoin or configure the free TURN relay.'
              : pc.connectionState === 'disconnected'
                ? 'Connection interrupted'
                : pc.connectionState,
        );
      };
      connection.on('connect', () =>
        connection.emit(
          'rtc:join',
          { callId: call.current },
          (ack: { ok: boolean; initiator?: boolean; message?: string }) => {
            if (!ack.ok) {
              setError(ack.message ?? 'Unable to join.');
              cleanup();
              setJoined(false);
              return;
            }
            initiator.current = !!ack.initiator;
            setStatus('Waiting for the other response team');
            setJoined(true);
          },
        ),
      );
      connection.on('connect_error', () =>
        setError('The consultation signaling connection is unavailable.'),
      );
      connection.on('rtc:peers', async ({ count }: { count: number }) => {
        if (count < 2) {
          setStatus('Waiting for the other response team');
          return;
        }
        if (!initiator.current || makingOffer.current) return;
        makingOffer.current = true;
        try {
          await pc.setLocalDescription(
            await pc.createOffer({ iceRestart: true }),
          );
          signal('offer', pc.localDescription?.toJSON());
        } catch (e) {
          setError((e as Error).message);
        } finally {
          makingOffer.current = false;
        }
      });
      connection.on('rtc:signal', async (data: Signal) => {
        try {
          if (data.type === 'candidate') {
            if (pc.remoteDescription) await pc.addIceCandidate(data.payload);
            else candidates.current.push(data.payload);
            return;
          }
          await pc.setRemoteDescription(data.payload);
          for (const candidate of candidates.current)
            await pc.addIceCandidate(candidate);
          candidates.current = [];
          if (data.type === 'offer') {
            await pc.setLocalDescription(await pc.createAnswer());
            signal('answer', pc.localDescription?.toJSON());
          }
        } catch {
          setError(
            'The media connection could not be negotiated. Leave and rejoin the consultation.',
          );
        }
      });
      connection.on('rtc:ended', () => {
        cleanup();
        setJoined(false);
        setStatus('Consultation ended');
      });
      let poor = 0;
      timer.current = setInterval(() => {
        void pc
          .getStats()
          .then((report) => {
            let available: number | undefined;
            let lost = 0;
            let received = 0;
            report.forEach(
              (s: {
                type: string;
                state?: string;
                availableOutgoingBitrate?: number;
                packetsLost?: number;
                packetsReceived?: number;
              }) => {
                if (s.type === 'candidate-pair' && s.state === 'succeeded')
                  available = s.availableOutgoingBitrate;
                if (s.type === 'remote-inbound-rtp') {
                  lost += s.packetsLost ?? 0;
                  received += s.packetsReceived ?? 0;
                }
              },
            );
            const loss = received + lost > 0 ? lost / (received + lost) : 0;
            const low =
              (available !== undefined && available < 150000) || loss > 0.1;
            poor = low ? poor + 1 : 0;
            setQuality(
              available !== undefined
                ? `Estimated uplink ${Math.round(available / 1000)} kbps`
                : 'Measuring connection',
            );
            for (const sender of pc.getSenders()) {
              if (sender.track?.kind !== 'video') continue;
              const parameters = sender.getParameters();
              if (!parameters.encodings?.length) continue;
              parameters.encodings[0].maxBitrate = low ? 150000 : 700000;
              void sender.setParameters(parameters).catch(() => {});
            }
            if (poor >= 2) {
              media.getVideoTracks().forEach((t) => {
                t.enabled = false;
              });
              setCamera(false);
              setQuality(
                'Low bandwidth detected · audio prioritized; re-enable camera when ready.',
              );
            }
          })
          .catch(() => {});
      }, 5000);
    } catch (e) {
      cleanup();
      setJoined(false);
      setError(
        (e as Error).name === 'NotAllowedError'
          ? 'Camera or microphone permission was denied. Allow access in browser and macOS settings, then try again.'
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  function toggle(kind: 'audio' | 'video') {
    for (const track of stream.current?.getTracks() ?? [])
      if (track.kind === kind) {
        track.enabled = !track.enabled;
        if (kind === 'audio') setMic(track.enabled);
        else setCamera(track.enabled);
      }
  }
  function end() {
    const connection = socket.current;
    if (connection)
      connection.timeout(5000).emit('rtc:end', {}, () => {
        cleanup();
        setJoined(false);
        setStatus('Consultation ended');
      });
    else cleanup();
  }
  return (
    <section className="consultation-panel">
      <h3>Crew–hospital consultation</h3>
      <p role="status">{status}</p>
      <div className="call-videos">
        <div>
          <video ref={local} autoPlay playsInline muted />
          <span>You</span>
        </div>
        <div>
          <video ref={remote} autoPlay playsInline controls />
          <span>Response partner</span>
        </div>
      </div>
      {!joined ? (
        <>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={audioOnly}
              onChange={(e) => setAudioOnly(e.target.checked)}
            />
            Join with microphone only
          </label>
          <Button disabled={busy} onClick={() => void join()}>
            {busy ? 'Connecting…' : 'Join consultation'}
          </Button>
        </>
      ) : (
        <div className="call-controls">
          <Button variant="outline" onClick={() => toggle('audio')}>
            {mic ? 'Mute microphone' : 'Unmute microphone'}
          </Button>
          {!audioOnly && (
            <Button variant="outline" onClick={() => toggle('video')}>
              {camera ? 'Pause camera' : 'Enable camera'}
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => {
              cleanup();
              setJoined(false);
              setStatus('Left consultation');
            }}
          >
            Leave call
          </Button>
          <Button onClick={end}>End consultation</Button>
        </div>
      )}
      {quality && <p>{quality}</p>}
      <p className="input-note">
        {relay
          ? 'A self-hosted TURN relay is configured.'
          : 'Uses direct WebRTC connections. Restrictive mobile or corporate networks may require a self-hosted TURN relay.'}{' '}
        No recording is performed.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

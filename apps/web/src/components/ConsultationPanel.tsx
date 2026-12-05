import { realtimeOptions } from '../lib/realtime-options';
import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api } from '../lib/api';
import { receivedMedia, type MediaCounter } from '../lib/call-media';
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
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const deadlines = useRef(new Map<string, ReturnType<typeof setTimeout>>());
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
  const [mediaNotice, setMediaNotice] = useState('');
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const [incoming, setIncoming] = useState({ audio: false, video: false });
  function cleanup() {
    generation.current++;
    for (const deadline of deadlines.current.values()) clearTimeout(deadline);
    deadlines.current.clear();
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
    initiator.current = false;
    makingOffer.current = false;
  }
  function leave(message = 'Left consultation') {
    cleanup();
    setBusy(false);
    setJoined(false);
    setQuality('');
    setPlaybackBlocked(false);
    setIncoming({ audio: false, video: false });
    setMediaNotice('');
    setStatus(message);
  }
  useEffect(() => () => cleanup(), [incidentId]);
  async function join() {
    cleanup();
    const attempt = generation.current;
    setBusy(true);
    setError('');
    setJoined(false);
    setQuality('');
    setPlaybackBlocked(false);
    setIncoming({ audio: false, video: false });
    setMediaNotice('');
    setStatus('Requesting camera and microphone access');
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
      let media: MediaStream;
      try {
        media = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: audioOnly
            ? false
            : {
                width: { ideal: 640 },
                height: { ideal: 360 },
                frameRate: { ideal: 20, max: 24 },
              },
        });
      } catch (error) {
        if (attempt !== generation.current) return;
        if (
          audioOnly ||
          ![
            'NotFoundError',
            'NotReadableError',
            'OverconstrainedError',
          ].includes((error as Error).name)
        )
          throw error;
        setStatus('Camera unavailable; trying microphone only');
        media = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: false,
        });
        if (attempt === generation.current)
          setMediaNotice(
            'Camera unavailable. You joined with microphone only; no video is being sent.',
          );
      }
      if (attempt !== generation.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      if (local.current) local.current.srcObject = media;
      const hasVideo = media
        .getTracks()
        .some((track) => track.kind === 'video');
      setCamera(hasVideo);
      setAudioOnly(!hasVideo);
      setMic(true);
      const response = await api<{ id: string }>(
        `/incidents/${incidentId}/call`,
        { method: 'POST', body: '{}' },
      );
      if (attempt !== generation.current) return;
      const pc = new RTCPeerConnection({ iceServers: config.iceServers });
      peer.current = pc;
      for (const track of media.getTracks()) pc.addTrack(track, media);
      const connection = io(realtimeOptions);
      socket.current = connection;
      const current = () =>
        attempt === generation.current && peer.current === pc;
      const fail = (message: string) => {
        if (!current()) return;
        leave('Unable to connect');
        setError(message);
      };
      const clearDeadline = (key: string) => {
        const deadline = deadlines.current.get(key);
        if (deadline !== undefined) clearTimeout(deadline);
        deadlines.current.delete(key);
      };
      const watch = (key: string, message: string, milliseconds = 30000) => {
        if (deadlines.current.has(key)) return;
        deadlines.current.set(
          key,
          setTimeout(() => fail(message), milliseconds),
        );
      };
      watch(
        'joining',
        'The consultation did not connect in time. Camera and microphone stopped. Check your connection and rejoin.',
        20000,
      );
      const signal = (type: string, payload: unknown) => {
        if (!current()) return;
        connection
          .timeout(8000)
          .emit(
            'rtc:signal',
            { callId: response.id, type, payload },
            (err: Error | null, ack?: { ok: boolean; message?: string }) => {
              if (!current()) return;
              if (err || !ack?.ok)
                setError(
                  ack?.message ??
                    'Signaling timed out. Leave and rejoin the consultation.',
                );
            },
          );
      };
      pc.onicecandidate = (e) => {
        if (e.candidate) signal('candidate', e.candidate.toJSON());
      };
      pc.ontrack = (e) => {
        if (!current()) return;
        if (remote.current) {
          remote.current.srcObject = e.streams[0] ?? new MediaStream([e.track]);
          void remote.current.play().catch(() => {
            if (current()) setPlaybackBlocked(true);
          });
        }
      };
      pc.onconnectionstatechange = () => {
        if (!current()) return;
        if (pc.connectionState === 'failed') {
          fail(
            'The media connection failed. Your camera and microphone have stopped. Rejoin the consultation; restrictive networks may require a TURN relay.',
          );
          return;
        }
        if (pc.connectionState === 'connected') clearDeadline('media');
        else if (['connecting', 'disconnected'].includes(pc.connectionState))
          watch(
            'media',
            'The media connection did not recover within 30 seconds. Camera and microphone stopped. Rejoin, or try microphone only.',
          );
        setStatus(
          pc.connectionState === 'connected'
            ? 'Connected'
            : pc.connectionState === 'disconnected'
              ? 'Connection interrupted'
              : pc.connectionState,
        );
      };
      connection.on('connect', () => {
        if (!current()) return;
        connection
          .timeout(8000)
          .emit(
            'rtc:join',
            { callId: response.id },
            (
              err: Error | null,
              ack?: { ok: boolean; initiator?: boolean; message?: string },
            ) => {
              if (!current()) return;
              if (err || !ack?.ok) {
                fail(
                  ack?.message ?? 'Unable to join the consultation. Try again.',
                );
                return;
              }
              clearDeadline('joining');
              clearDeadline('signaling');
              setError('');
              initiator.current = !!ack.initiator;
              setStatus('Waiting for the other response team');
              setBusy(false);
              setJoined(true);
            },
          );
      });
      connection.on('connect_error', () =>
        fail(
          'The consultation signaling connection is unavailable. Your camera and microphone have been stopped.',
        ),
      );
      connection.on('disconnect', () => {
        if (current()) {
          setStatus('Signaling interrupted; reconnecting (up to 30 seconds)');
          watch(
            'signaling',
            'The response-team connection did not recover within 30 seconds. Camera and microphone stopped. Rejoin to confirm access and reconnect.',
          );
        }
      });
      connection.on('rtc:peers', async ({ count }: { count: number }) => {
        if (!current()) return;
        if (count < 2) {
          setStatus('Waiting for the other response team');
          if (remote.current) remote.current.srcObject = null;
          setIncoming({ audio: false, video: false });
          return;
        }
        if (!initiator.current || makingOffer.current) return;
        makingOffer.current = true;
        try {
          const offer = await pc.createOffer({ iceRestart: true });
          if (!current()) return;
          await pc.setLocalDescription(offer);
          signal('offer', pc.localDescription?.toJSON());
        } catch (e) {
          if (current()) setError((e as Error).message);
        } finally {
          if (current()) makingOffer.current = false;
        }
      });
      connection.on('rtc:signal', async (data: Signal) => {
        if (!current()) return;
        try {
          if (data.type === 'candidate') {
            if (pc.remoteDescription) await pc.addIceCandidate(data.payload);
            else candidates.current.push(data.payload);
            return;
          }
          await pc.setRemoteDescription(data.payload);
          if (!current()) return;
          for (const candidate of candidates.current) {
            if (!current()) return;
            await pc.addIceCandidate(candidate);
          }
          candidates.current = [];
          if (data.type === 'offer') {
            const answer = await pc.createAnswer();
            if (!current()) return;
            await pc.setLocalDescription(answer);
            signal('answer', pc.localDescription?.toJSON());
          }
        } catch {
          if (!current()) return;
          setError(
            'The media connection could not be negotiated. Leave and rejoin the consultation.',
          );
        }
      });
      connection.on('rtc:ended', () => {
        if (current()) leave('Consultation ended');
      });
      let poor = 0;
      let counters = new Map<string, number>();
      timer.current = setInterval(() => {
        void pc
          .getStats()
          .then((report) => {
            if (!current()) return;
            const samples: MediaCounter[] = [];
            report.forEach((stat) => samples.push(stat));
            const activity = receivedMedia(samples, counters);
            counters = activity.next;
            setIncoming({ audio: activity.audio, video: activity.video });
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
          .catch(() => {
            if (current()) {
              setIncoming({ audio: false, video: false });
              setQuality(
                'Media activity could not be checked. Confirm sound and picture with your teammate.',
              );
            }
          });
      }, 5000);
    } catch (e) {
      if (attempt !== generation.current) return;
      leave('Unable to connect');
      setError(
        (e as Error).name === 'NotAllowedError'
          ? 'Camera or microphone permission was denied. Allow access in browser and macOS settings, then try again.'
          : (e as Error).message,
      );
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
    const attempt = generation.current;
    // Stop capture immediately; wait only for confirmation that the shared call ended.
    stream.current?.getTracks().forEach((track) => track.stop());
    setBusy(true);
    setStatus('Ending consultation');
    if (!connection?.connected) {
      leave('Left consultation; shared end was not confirmed');
      return;
    }
    connection
      .timeout(5000)
      .emit(
        'rtc:end',
        {},
        (err: Error | null, ack?: { ok: boolean; message?: string }) => {
          if (attempt !== generation.current) return;
          leave(
            !err && ack?.ok
              ? 'Consultation ended'
              : 'Left consultation; shared end was not confirmed',
          );
          if (err || !ack?.ok)
            setError(
              ack?.message ??
                'The server did not confirm that the other participant’s call ended.',
            );
        },
      );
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
          <video
            ref={remote}
            autoPlay
            playsInline
            aria-label="Response partner live video"
            onPlaying={() => setPlaybackBlocked(false)}
          />
          <span>Response partner</span>
        </div>
      </div>
      {!joined ? (
        <>
          <label className="checkbox-field">
            <input
              type="checkbox"
              disabled={busy}
              checked={audioOnly}
              onChange={(e) => setAudioOnly(e.target.checked)}
            />
            Join with microphone only
          </label>
          <Button disabled={busy} onClick={() => void join()}>
            {busy ? 'Connecting…' : 'Join consultation'}
          </Button>
          {busy && (
            <Button
              variant="outline"
              onClick={() => leave('Connection cancelled')}
            >
              Cancel connection
            </Button>
          )}
        </>
      ) : (
        <div className="call-controls">
          <Button
            disabled={busy}
            variant="outline"
            onClick={() => toggle('audio')}
          >
            {mic ? 'Mute microphone' : 'Unmute microphone'}
          </Button>
          {!audioOnly && (
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => toggle('video')}
            >
              {camera ? 'Pause camera' : 'Enable camera'}
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => {
              leave();
            }}
          >
            Leave call
          </Button>
          <Button disabled={busy} onClick={end}>
            End consultation
          </Button>
        </div>
      )}
      {joined && (
        <p role="status">
          Incoming audio:{' '}
          {incoming.audio ? 'receiving data' : 'waiting for data'} · Incoming
          video: {incoming.video ? 'receiving data' : 'waiting for data'}.
          Checked every 5 seconds; confirm sound and picture with your teammate.
        </p>
      )}
      {joined && playbackBlocked && (
        <div role="status">
          <p>
            Your browser paused incoming sound and picture. Select Play to start
            playback.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              const video = remote.current;
              if (video)
                void video
                  .play()
                  .then(() => setPlaybackBlocked(false))
                  .catch(() => setPlaybackBlocked(true));
            }}
          >
            Play response audio and video
          </Button>
        </div>
      )}
      {mediaNotice && <p role="status">{mediaNotice}</p>}
      {quality && <p>{quality}</p>}
      <p className="input-note">
        {relay
          ? 'A self-hosted TURN relay is configured.'
          : 'Uses direct WebRTC connections. Restrictive mobile or corporate networks may require a self-hosted TURN relay.'}{' '}
        Interrupted media or signaling stops camera and microphone after 30
        seconds. No recording is performed.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

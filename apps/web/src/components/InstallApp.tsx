import { useEffect, useState } from 'react';
import { Button } from './ui/button';
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)');
    const check = () => setInstalled(media.matches);
    check();
    const ready = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const done = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', done);
    media.addEventListener('change', check);
    return () => {
      window.removeEventListener('beforeinstallprompt', ready);
      window.removeEventListener('appinstalled', done);
      media.removeEventListener('change', check);
    };
  }, []);
  if (installed)
    return <p className="input-note">RESQ Grid is running as an app.</p>;
  return (
    <details className="install-app">
      <summary>Add RESQ Grid to your home screen</summary>
      <p>
        Open SOS directly from your home screen. Installation is optional and
        free.
      </p>
      {prompt ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            void (async () => {
              try {
                await prompt.prompt();
                const choice = await prompt.userChoice;
                setMessage(
                  choice.outcome === 'accepted'
                    ? 'Follow your browser’s installation steps.'
                    : 'You can continue in your browser.',
                );
              } catch {
                setMessage(
                  'Use your browser menu to install or add to your home screen.',
                );
              } finally {
                setPrompt(null);
              }
            })();
          }}
        >
          Install RESQ Grid
        </Button>
      ) : (
        <p>
          On iPhone or iPad, use your browser’s Share menu → Add to Home Screen.
          On Android or desktop, use the browser menu → Install app / Add to
          Home Screen when offered.
        </p>
      )}
      <p className="input-note">
        Sending SOS needs a connection. Installing the app does not turn it into
        an emergency telephone service.
      </p>
      {message && <p role="status">{message}</p>}
    </details>
  );
}

/** In-app dialog queue for web, where window.confirm/alert can be blocked (e.g. iOS after "block dialogs"). */
export interface DialogRequest {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  resolve: (ok: boolean) => void;
}

type Listener = (queue: DialogRequest[]) => void;

let queue: DialogRequest[] = [];
const listeners = new Set<Listener>();
let hostMounted = 0;

const emit = () => listeners.forEach((l) => l(queue));

export function hasDialogHost() {
  return hostMounted > 0;
}

export function showDialog(req: Omit<DialogRequest, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    queue = [...queue, { ...req, resolve }];
    emit();
  });
}

export function answerDialog(ok: boolean) {
  const [first, ...rest] = queue;
  if (!first) return;
  queue = rest;
  emit();
  first.resolve(ok);
}

export function subscribeDialogs(l: Listener) {
  hostMounted++;
  listeners.add(l);
  l(queue);
  return () => {
    hostMounted--;
    listeners.delete(l);
  };
}

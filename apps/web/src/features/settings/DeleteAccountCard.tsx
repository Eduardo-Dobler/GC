import { AlertTriangle, Trash2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/AuthProvider';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';

export function DeleteAccountCard({ disabled }: { disabled: boolean }) {
  const { deleteAccount } = useAuth();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function show() {
    setError('');
    setPassword('');
    setOpen(true);
  }

  function close() {
    if (busy) return;
    setOpen(false);
    setPassword('');
    trigger.current?.focus();
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password || busy) return;

    setBusy(true);
    setError('');
    try {
      await deleteAccount(password);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível excluir sua conta.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface settings-card settings-account" aria-labelledby="settings-account-title">
      <header className="settings-card__header">
        <span className="settings-card__icon" aria-hidden="true"><AlertTriangle size={21} /></span>
        <div><h2 id="settings-account-title">Exclusão da conta</h2><p>Remova sua conta e seus dados pessoais do GC.</p></div>
      </header>
      <Button ref={trigger} variant="danger" onClick={show} disabled={disabled}><Trash2 size={17} /> Deletar Conta</Button>
      <Modal open={open} title="Deletar sua conta?" onClose={close} footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>Cancelar</Button>
          <Button type="submit" form="delete-account-form" variant="danger" disabled={busy || !password}>
            <Trash2 size={17} /> {busy ? 'Excluindo...' : 'Confirmar exclusão'}
          </Button>
        </>
      }>
        <form id="delete-account-form" onSubmit={confirm}>
          <p className="helper-text">A exclusão encerra suas sessões e remove seu perfil, anotações e mensagens. Conversas que ficarem com apenas uma pessoa também serão excluídas.</p>
          <p className="helper-text">Se você for dono de uma comunidade, outro membro assumirá o cargo. Comunidades que você deixar vazias serão excluídas.</p>
          <label className="form-field">
            Senha atual
            <input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} disabled={busy} required autoFocus />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
        </form>
      </Modal>
    </section>
  );
}

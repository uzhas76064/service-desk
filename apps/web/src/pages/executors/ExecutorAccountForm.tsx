import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { executorAccountSchema } from '@service-desk/shared';
import { api } from '../../api.js';
import { Modal } from '../../components/Modal.js';

interface Props {
  executor: { id: number; full_name: string };
  onClose: () => void;
  onCreated: (login: string) => void;
}

export function ExecutorAccountForm({ executor, onClose, onCreated }: Props) {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const create = useMutation({
    mutationFn: (data: { login: string; password: string }) => api.executors.createAccount(executor.id, data),
    onSuccess: (account) => onCreated(account.login),
    onError: (failure: Error) => setError(failure.message),
  });

  return (
    <Modal title={`Вход в панель — ${executor.full_name}`} onClose={onClose}>
      <form onSubmit={(event) => {
        event.preventDefault();
        const result = executorAccountSchema.safeParse({ login, password });
        if (!result.success) {
          setError(result.error.issues[0].message);
          return;
        }
        setError('');
        create.mutate(result.data);
      }}>
        {error && <p role="alert" className="error-msg">{error}</p>}
        <div className="form-group">
          <label className="form-label" htmlFor="executor-account-login">Логин</label>
          <input id="executor-account-login" className="form-input" autoComplete="off"
            value={login} onChange={(event) => setLogin(event.target.value)} required />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="executor-account-password">Пароль</label>
          <input id="executor-account-password" className="form-input" type="password" autoComplete="new-password"
            value={password} onChange={(event) => setPassword(event.target.value)} required />
        </div>
        <button type="submit" className="btn btn-primary" disabled={create.isPending}>Создать аккаунт</button>
      </form>
    </Modal>
  );
}

import { ChangeEvent, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../services/api';

const MAX_BYTES = 4 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

interface Props {
  value: string;
  onChange: (url: string) => void;
  error?: string;
}

export function ImageUpload({ value, onChange, error }: Props) {
  const [uploading, setUploading] = useState(false);
  const [localError, setLocalError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const { handleUnauthorized } = useAuth();

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setLocalError('');

    // Checagem rápida no navegador (conveniência). O backend valida de novo — é ele quem decide.
    if (!ALLOWED.includes(file.type)) return setLocalError('Formato não permitido. Envie JPG, PNG ou WebP.');
    if (file.size > MAX_BYTES) return setLocalError('A imagem excede o limite de 4 MB.');

    setUploading(true);
    try {
      const { data } = await api.admin.uploadImage(file);
      onChange(data.url);
    } catch (err) {
      if (handleUnauthorized(err)) return;
      setLocalError(err instanceof ApiError ? err.message : 'Falha no upload da imagem.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  const message = localError || error;

  return (
    <div className="field">
      <label htmlFor="image">Imagem de capa</label>
      {value && (
        <div className="image-preview">
          <img src={value} alt="Pré-visualização da imagem enviada" />
          <button type="button" className="btn btn-small" onClick={() => onChange('')}>
            Remover imagem
          </button>
        </div>
      )}
      <input id="image" ref={inputRef} type="file" accept={ALLOWED.join(',')} onChange={handleFile} disabled={uploading} aria-invalid={Boolean(message)} aria-describedby={message ? 'image-hint image-error' : 'image-hint'} />
      <p id="image-hint" className="hint">{uploading ? 'Enviando imagem…' : 'JPG, PNG ou WebP, até 4 MB.'}</p>
      {message && (
        <p id="image-error" className="field-error" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}

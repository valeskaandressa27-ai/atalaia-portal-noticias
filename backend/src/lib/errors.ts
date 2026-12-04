// Erro "esperado" da aplicação: carrega status HTTP, um código estável e uma mensagem segura para o cliente.
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: { field: string; message: string }[],
  ) {
    super(message);
    this.name = 'AppError';
  }
}

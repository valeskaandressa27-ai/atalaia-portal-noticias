const longDate = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const shortDateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export const formatDate = (iso: string | null) => (iso ? longDate.format(new Date(iso)) : '');
export const formatDateTime = (iso: string | null) => (iso ? shortDateTime.format(new Date(iso)) : '—');

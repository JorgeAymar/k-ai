/**
 * Umbrales de bloqueo del login por código. Viven aquí (y no en app/login/actions.ts) porque un archivo
 * "use server" solo puede exportar funciones asíncronas.
 *  - Por (correo, IP): IP_MAX_FAILS_30M en 30 min o IP_MAX_FAILS_24H en 24 h bloquean solo esa IP para ese correo durante IP_LOCK_MINUTES.
 *  - Tope global por correo, de cualquier IP: MAX_CODE_FAILS_24H bloquean la cuenta (users.locked_until = CODE_LOCK_MINUTES).
 */
export const MAX_CODE_FAILS_24H = 40;
export const CODE_LOCK_MINUTES = 60;
export const IP_MAX_FAILS_30M = 10;
export const IP_MAX_FAILS_24H = 20;
export const IP_LOCK_MINUTES = 30;

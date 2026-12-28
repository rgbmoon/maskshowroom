/** Та часть `fetch`, которой пользуются клиент API и загрузчик моделей. */
export type Fetch = (url: string, init: RequestInit) => Promise<Response>

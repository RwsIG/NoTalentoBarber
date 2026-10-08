import { createApp } from "./__core/app";
import { createSecureApp } from "./app";

export { router } from "./app";
export type { AppRouter, AppRouterClient } from "./app";

export default createSecureApp(createApp);

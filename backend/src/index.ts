import { createApp } from "./app";
import { config } from "./config";
import { verifyMailTransport } from "./mail";

async function main() {
  await verifyMailTransport();
  createApp().listen(config.port, () => {
    console.log(`API: http://localhost:${config.port}/api`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

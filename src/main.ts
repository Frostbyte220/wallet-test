import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import os from 'node:os';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const instanceId = os.hostname();

  app.use(
    (
      _req: unknown,
      res: { setHeader: (k: string, v: string) => void },
      next: () => void,
    ) => {
      res.setHeader('X-Instance-Id', instanceId);
      next();
    },
  );

  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
  console.log(
    `Wallet NestJS replica [${instanceId}] listening on port ${process.env.PORT ?? 3000}`,
  );
}

await bootstrap();

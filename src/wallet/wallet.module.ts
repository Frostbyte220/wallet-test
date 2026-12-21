import { Module } from '@nestjs/common';
import { AccountResolver, UserResolver } from './wallet.resolver.js';
import { WalletService } from './wallet.service.js';

@Module({
  providers: [WalletService, UserResolver, AccountResolver],
  exports: [WalletService],
})
export class WalletModule {}

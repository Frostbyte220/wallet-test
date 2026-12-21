import {
  Args,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { WalletService } from './wallet.service.js';
import {
  AccountModel,
  DepositInput,
  MonthlyStatModel,
  TransactionModel,
  TransferInput,
  TransferResultModel,
  UserModel,
  WithdrawInput,
} from './wallet.types.js';

@Resolver(() => UserModel)
export class UserResolver {
  constructor(private readonly walletService: WalletService) {}

  @Query(() => UserModel, { nullable: true })
  async user(@Args('name') name: string): Promise<UserModel | null> {
    return this.walletService.getUserByName(name);
  }

  @ResolveField(() => [MonthlyStatModel])
  async monthlyStats(
    @Parent() user: UserModel,
    @Args('currency', { nullable: true }) currency?: string,
  ): Promise<MonthlyStatModel[]> {
    return this.walletService.loadMonthlyStatsForUser(user.id, currency);
  }

  @Mutation(() => AccountModel)
  async deposit(@Args('input') input: DepositInput): Promise<AccountModel> {
    return this.walletService.deposit(input.accountId, input.amount);
  }

  @Mutation(() => AccountModel)
  async withdraw(@Args('input') input: WithdrawInput): Promise<AccountModel> {
    return this.walletService.withdraw(input.accountId, input.amount);
  }

  @Mutation(() => TransferResultModel)
  async transfer(
    @Args('input') input: TransferInput,
  ): Promise<TransferResultModel> {
    return this.walletService.transfer(
      input.fromAccountId,
      input.toAccountId,
      input.amount,
    );
  }
}

@Resolver(() => AccountModel)
export class AccountResolver {
  constructor(private readonly walletService: WalletService) {}

  @ResolveField(() => [TransactionModel])
  async transactions(
    @Parent() account: AccountModel,
  ): Promise<TransactionModel[]> {
    return this.walletService.loadTransactionsForAccount(account.id);
  }
}

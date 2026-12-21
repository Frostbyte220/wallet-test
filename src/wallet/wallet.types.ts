import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';

@ObjectType('Transaction')
export class TransactionModel {
  @Field(() => ID)
  id!: number;

  @Field(() => Int, { nullable: true })
  accountFromId!: number | null;

  @Field(() => Int, { nullable: true })
  accountToId!: number | null;

  @Field(() => String)
  amount!: string;

  @Field(() => String)
  status!: string;

  @Field(() => Int, { nullable: true })
  parentId!: number | null;

  @Field(() => String)
  createdAt!: string;
}

@ObjectType('Account')
export class AccountModel {
  @Field(() => ID)
  id!: number;

  @Field(() => String)
  currency!: string;

  @Field(() => String)
  balance!: string;

  @Field(() => String)
  available!: string;

  @Field(() => [TransactionModel])
  transactions!: TransactionModel[];
}

@ObjectType('MonthlyStat')
export class MonthlyStatModel {
  @Field(() => String)
  month!: string;

  @Field(() => String)
  currency!: string;

  @Field(() => String)
  income!: string;

  @Field(() => String)
  expense!: string;

  @Field(() => Int)
  count!: number;
}

@ObjectType('User')
export class UserModel {
  @Field(() => ID)
  id!: number;

  @Field(() => String)
  name!: string;

  @Field(() => [AccountModel])
  accounts!: AccountModel[];

  @Field(() => [MonthlyStatModel])
  monthlyStats!: MonthlyStatModel[];
}

@InputType()
export class DepositInput {
  @Field(() => Int)
  accountId!: number;

  @Field(() => String)
  amount!: string;
}

@InputType()
export class WithdrawInput {
  @Field(() => Int)
  accountId!: number;

  @Field(() => String)
  amount!: string;
}

@InputType()
export class TransferInput {
  @Field(() => Int)
  fromAccountId!: number;

  @Field(() => Int)
  toAccountId!: number;

  @Field(() => String)
  amount!: string;
}

@ObjectType('TransferResult')
export class TransferResultModel {
  @Field(() => TransactionModel)
  transaction!: TransactionModel;

  @Field(() => AccountModel)
  fromAccount!: AccountModel;

  @Field(() => AccountModel)
  toAccount!: AccountModel;
}

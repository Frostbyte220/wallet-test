import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AccountModel,
  MonthlyStatModel,
  TransactionModel,
  TransferResultModel,
  UserModel,
} from './wallet.types.js';

const POSITIVE_AMOUNT_RE = /^\d+(?:\.\d{1,2})?$/;

interface AccountBalanceRow {
  id: number;
  currency: string;
  balance: string;
  available: string;
}

interface MonthlyStatRow {
  month: string;
  currency: string;
  income: string;
  expense: string;
  count: bigint;
}

interface LockedAccountRow {
  id: number;
  currency: string;
}

function normalizePositiveAmount(raw: string): string {
  const trimmed = raw.trim();
  if (!POSITIVE_AMOUNT_RE.test(trimmed)) {
    throw new BadRequestException(
      'Amount must be a positive decimal string with up to 2 decimal places',
    );
  }
  const [wholePart = '0', fracPart = ''] = trimmed.split('.');
  const cents = BigInt(wholePart) * 100n + BigInt(fracPart.padEnd(2, '0'));
  if (cents <= 0n) {
    throw new BadRequestException('Amount must be greater than zero');
  }
  const whole = cents / 100n;
  const frac = (cents % 100n).toString().padStart(2, '0');
  return `${whole.toString()}.${frac}`;
}

function centsFromDecimalString(val: string): bigint {
  const neg = val.startsWith('-');
  const abs = neg ? val.slice(1) : val;
  const [w = '0', f = ''] = abs.split('.');
  const cents = BigInt(w) * 100n + BigInt(f.padEnd(2, '0').slice(0, 2));
  return neg ? -cents : cents;
}

function mapTx(tx: {
  id: number;
  accountFromId: number | null;
  accountToId: number | null;
  amount: { toFixed: (digits?: number) => string } | string | number;
  status: string;
  parentId: number | null;
  createdAt: Date;
}): TransactionModel {
  const amountStr =
    typeof tx.amount === 'object' &&
    tx.amount !== null &&
    'toFixed' in tx.amount
      ? tx.amount.toFixed(2)
      : Number(tx.amount).toFixed(2);
  return {
    id: tx.id,
    accountFromId: tx.accountFromId,
    accountToId: tx.accountToId,
    amount: amountStr,
    status: tx.status,
    parentId: tx.parentId,
    createdAt: tx.createdAt.toISOString(),
  };
}

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  async getUserByName(name: string): Promise<UserModel | null> {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new BadRequestException('User name is required');
    }

    // Exact case-sensitive match (seed contains both 'Alice' and 'alice', 'Charlie' and 'Charlotte')
    const user = await this.prisma.user.findFirst({
      where: { name: { equals: trimmed } },
      orderBy: { id: 'asc' },
    });
    if (!user) {
      return null;
    }

    const accounts = await this.loadAccountsForUser(user.id);
    return {
      id: user.id,
      name: user.name,
      accounts,
      monthlyStats: [],
    };
  }

  async loadAccountsForUser(userId: number): Promise<AccountModel[]> {
    // Compute exact balance and available in a single SQL query (zero N+1, exact NUMERIC arithmetic).
    // Only unresolved outgoing HELD transactions (no child COMPLETED/FAILED referencing parent_id) reduce available.
    const rows = await this.prisma.$queryRaw<AccountBalanceRow[]>`
      SELECT
        a.id,
        TRIM(a.currency) AS currency,
        COALESCE(
          (SELECT SUM(CASE WHEN t.account_to = a.id THEN t.amount ELSE -t.amount END)
           FROM transactions t
           WHERE t.status = 'COMPLETED'
             AND (t.account_to = a.id OR t.account_from = a.id)),
          0
        )::numeric(18,2)::text AS balance,
        (
          COALESCE(
            (SELECT SUM(CASE WHEN t.account_to = a.id THEN t.amount ELSE -t.amount END)
             FROM transactions t
             WHERE t.status = 'COMPLETED'
               AND (t.account_to = a.id OR t.account_from = a.id)),
            0
          )
          - COALESCE(
            (SELECT SUM(t.amount)
             FROM transactions t
             WHERE t.status = 'HELD'
               AND t.account_from = a.id
               AND NOT EXISTS (
                 SELECT 1 FROM transactions c
                 WHERE c.parent_id = t.id
                   AND c.status IN ('COMPLETED', 'FAILED')
               )),
            0
          )
        )::numeric(18,2)::text AS available
      FROM accounts a
      WHERE a.user_id = ${userId}
      ORDER BY a.id ASC
    `;

    return rows.map((row) => ({
      id: row.id,
      currency: row.currency,
      balance: row.balance,
      available: row.available,
      transactions: [],
    }));
  }

  async loadTransactionsForAccount(
    accountId: number,
  ): Promise<TransactionModel[]> {
    const txs = await this.prisma.transaction.findMany({
      where: {
        OR: [{ accountFromId: accountId }, { accountToId: accountId }],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return txs.map(mapTx);
  }

  async loadMonthlyStatsForUser(
    userId: number,
    currency?: string,
  ): Promise<MonthlyStatModel[]> {
    const normalizedCurrency = currency?.trim().toUpperCase();

    // Cut months in UTC; exclude internal transfers between the user's own accounts;
    // group by (month, currency) so USD/EUR/GBP are never summed together.
    const rows = normalizedCurrency
      ? await this.prisma.$queryRaw<MonthlyStatRow[]>`
          WITH user_accounts AS (
            SELECT id, TRIM(currency) AS currency
            FROM accounts
            WHERE user_id = ${userId}
              AND TRIM(currency) = ${normalizedCurrency}
          ),
          user_txs AS (
            SELECT
              to_char(date_trunc('month', t.created_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS month,
              COALESCE(to_acc.currency, from_acc.currency) AS currency,
              CASE WHEN to_acc.id IS NOT NULL THEN t.amount ELSE 0 END AS income,
              CASE WHEN from_acc.id IS NOT NULL THEN t.amount ELSE 0 END AS expense
            FROM transactions t
            LEFT JOIN user_accounts from_acc ON from_acc.id = t.account_from
            LEFT JOIN user_accounts to_acc ON to_acc.id = t.account_to
            WHERE t.status = 'COMPLETED'
              AND (from_acc.id IS NOT NULL OR to_acc.id IS NOT NULL)
              AND NOT (from_acc.id IS NOT NULL AND to_acc.id IS NOT NULL)
          )
          SELECT
            month,
            currency,
            COALESCE(SUM(income), 0)::numeric(18,2)::text AS income,
            COALESCE(SUM(expense), 0)::numeric(18,2)::text AS expense,
            COUNT(*)::bigint AS count
          FROM user_txs
          GROUP BY month, currency
          ORDER BY month ASC, currency ASC
        `
      : await this.prisma.$queryRaw<MonthlyStatRow[]>`
          WITH all_user_accounts AS (
            SELECT id, TRIM(currency) AS currency
            FROM accounts
            WHERE user_id = ${userId}
          ),
          user_txs AS (
            SELECT
              to_char(date_trunc('month', t.created_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS month,
              COALESCE(to_acc.currency, from_acc.currency) AS currency,
              CASE WHEN to_acc.id IS NOT NULL THEN t.amount ELSE 0 END AS income,
              CASE WHEN from_acc.id IS NOT NULL THEN t.amount ELSE 0 END AS expense
            FROM transactions t
            LEFT JOIN all_user_accounts from_acc ON from_acc.id = t.account_from
            LEFT JOIN all_user_accounts to_acc ON to_acc.id = t.account_to
            WHERE t.status = 'COMPLETED'
              AND (from_acc.id IS NOT NULL OR to_acc.id IS NOT NULL)
              AND NOT (from_acc.id IS NOT NULL AND to_acc.id IS NOT NULL)
          )
          SELECT
            month,
            currency,
            COALESCE(SUM(income), 0)::numeric(18,2)::text AS income,
            COALESCE(SUM(expense), 0)::numeric(18,2)::text AS expense,
            COUNT(*)::bigint AS count
          FROM user_txs
          GROUP BY month, currency
          ORDER BY month ASC, currency ASC
        `;

    return rows.map((r) => ({
      month: r.month,
      currency: r.currency,
      income: r.income,
      expense: r.expense,
      count: Number(r.count),
    }));
  }

  async deposit(accountId: number, rawAmount: string): Promise<AccountModel> {
    const amount = normalizePositiveAmount(rawAmount);

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<LockedAccountRow[]>`
        SELECT id, TRIM(currency) AS currency
        FROM accounts
        WHERE id = ${accountId}
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException(`Account #${accountId} not found`);
      }

      await tx.transaction.create({
        data: {
          accountFromId: null,
          accountToId: accountId,
          amount,
          status: 'COMPLETED',
        },
      });

      return this.loadSingleAccount(tx, accountId);
    });
  }

  async withdraw(accountId: number, rawAmount: string): Promise<AccountModel> {
    const amount = normalizePositiveAmount(rawAmount);
    const requestedCents = centsFromDecimalString(amount);

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<LockedAccountRow[]>`
        SELECT id, TRIM(currency) AS currency
        FROM accounts
        WHERE id = ${accountId}
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException(`Account #${accountId} not found`);
      }

      const current = await this.loadSingleAccount(tx, accountId);
      const availableCents = centsFromDecimalString(current.available);
      if (availableCents < requestedCents) {
        throw new ConflictException(
          `Insufficient available funds on account #${accountId}: available ${current.available}, requested ${amount}`,
        );
      }

      await tx.transaction.create({
        data: {
          accountFromId: accountId,
          accountToId: null,
          amount,
          status: 'COMPLETED',
        },
      });

      return this.loadSingleAccount(tx, accountId);
    });
  }

  async transfer(
    fromAccountId: number,
    toAccountId: number,
    rawAmount: string,
  ): Promise<TransferResultModel> {
    if (fromAccountId === toAccountId) {
      throw new BadRequestException('Cannot transfer to the same account');
    }
    const amount = normalizePositiveAmount(rawAmount);
    const requestedCents = centsFromDecimalString(amount);

    // Deterministic lock ordering prevents AB/BA deadlocks across concurrent replicas.
    const [firstId, secondId] =
      fromAccountId < toAccountId
        ? [fromAccountId, toAccountId]
        : [toAccountId, fromAccountId];

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<LockedAccountRow[]>`
        SELECT id, TRIM(currency) AS currency
        FROM accounts
        WHERE id IN (${firstId}, ${secondId})
        ORDER BY id ASC
        FOR UPDATE
      `;

      const fromRow = locked.find((r) => r.id === fromAccountId);
      const toRow = locked.find((r) => r.id === toAccountId);
      if (!fromRow) {
        throw new NotFoundException(
          `Source account #${fromAccountId} not found`,
        );
      }
      if (!toRow) {
        throw new NotFoundException(
          `Destination account #${toAccountId} not found`,
        );
      }
      if (fromRow.currency !== toRow.currency) {
        throw new BadRequestException(
          `Currency mismatch: ${fromRow.currency} vs ${toRow.currency}`,
        );
      }

      const fromBefore = await this.loadSingleAccount(tx, fromAccountId);
      const availableCents = centsFromDecimalString(fromBefore.available);
      if (availableCents < requestedCents) {
        throw new ConflictException(
          `Insufficient available funds on account #${fromAccountId}: available ${fromBefore.available}, requested ${amount}`,
        );
      }

      const created = await tx.transaction.create({
        data: {
          accountFromId: fromAccountId,
          accountToId: toAccountId,
          amount,
          status: 'COMPLETED',
        },
      });

      const [fromAccount, toAccount] = await Promise.all([
        this.loadSingleAccount(tx, fromAccountId),
        this.loadSingleAccount(tx, toAccountId),
      ]);

      return {
        transaction: mapTx(created),
        fromAccount,
        toAccount,
      };
    });
  }

  private async loadSingleAccount(
    tx: Pick<PrismaService, '$queryRaw'>,
    accountId: number,
  ): Promise<AccountModel> {
    const rows = await tx.$queryRaw<AccountBalanceRow[]>`
      SELECT
        a.id,
        TRIM(a.currency) AS currency,
        COALESCE(
          (SELECT SUM(CASE WHEN t.account_to = a.id THEN t.amount ELSE -t.amount END)
           FROM transactions t
           WHERE t.status = 'COMPLETED'
             AND (t.account_to = a.id OR t.account_from = a.id)),
          0
        )::numeric(18,2)::text AS balance,
        (
          COALESCE(
            (SELECT SUM(CASE WHEN t.account_to = a.id THEN t.amount ELSE -t.amount END)
             FROM transactions t
             WHERE t.status = 'COMPLETED'
               AND (t.account_to = a.id OR t.account_from = a.id)),
            0
          )
          - COALESCE(
            (SELECT SUM(t.amount)
             FROM transactions t
             WHERE t.status = 'HELD'
               AND t.account_from = a.id
               AND NOT EXISTS (
                 SELECT 1 FROM transactions c
                 WHERE c.parent_id = t.id
                   AND c.status IN ('COMPLETED', 'FAILED')
               )),
            0
          )
        )::numeric(18,2)::text AS available
      FROM accounts a
      WHERE a.id = ${accountId}
    `;
    const row = rows[0];
    if (!row) {
      throw new NotFoundException(`Account #${accountId} not found`);
    }
    return {
      id: row.id,
      currency: row.currency,
      balance: row.balance,
      available: row.available,
      transactions: [],
    };
  }
}

import { budgetSchema, categorySchema, transactionSchema, walletSchema } from './schemas';
import {
  debtPaymentSchema,
  debtSchema,
  goalDepositSchema,
  goalSchema,
  recurringSchema,
  settingSchema,
} from './schemas-extra';

/** Registry entitas yang disinkronkan: tambah entitas baru di sini, sync ikut otomatis. */
export const entitySchemas = {
  wallet: walletSchema,
  category: categorySchema,
  transaction: transactionSchema,
  budget: budgetSchema,
  recurring: recurringSchema,
  debt: debtSchema,
  debtPayment: debtPaymentSchema,
  goal: goalSchema,
  goalDeposit: goalDepositSchema,
  setting: settingSchema,
} as const;
export type EntityName = keyof typeof entitySchemas;
export const ENTITY_NAMES = Object.keys(entitySchemas) as EntityName[];

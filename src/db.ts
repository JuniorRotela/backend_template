// src/data-source.ts
import "reflect-metadata";
import { DataSource } from "typeorm";
import { User } from "./entities/User"; // importa tus entidades reales
import { StockProduct } from "./entities/StockProduct";
import { StockPurchase } from "./entities/StockPurchase";
import { StockPurchaseItem } from "./entities/StockPurchaseItem";
import { DishRecipe } from "./entities/DishRecipe";
import { StockMovement } from "./entities/StockMovement";
import { StockLoss } from "./entities/StockLoss";
import { Expense } from "./entities/Expense";
import { ExtraIncome } from "./entities/ExtraIncome";
import { AdminActivityLog } from "./entities/AdminActivityLog";
import { GourmetClient } from "./entities/GourmetClient";
import { GourmetConfig } from "./entities/GourmetConfig";

export const AppDataSource = new DataSource({
  type: "mysql",
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  username: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE,
  entities: [User, StockProduct, StockPurchase, StockPurchaseItem, DishRecipe, StockMovement, StockLoss, Expense, ExtraIncome, AdminActivityLog, GourmetClient, GourmetConfig], // acá van tus entidades
  logging: true,
  synchronize: true,
});

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppDataSource = void 0;
// src/data-source.ts
require("reflect-metadata");
const typeorm_1 = require("typeorm");
const User_1 = require("./entities/User"); // importa tus entidades reales
const StockProduct_1 = require("./entities/StockProduct");
const StockPurchase_1 = require("./entities/StockPurchase");
const StockPurchaseItem_1 = require("./entities/StockPurchaseItem");
const DishRecipe_1 = require("./entities/DishRecipe");
const StockMovement_1 = require("./entities/StockMovement");
const StockLoss_1 = require("./entities/StockLoss");
const Expense_1 = require("./entities/Expense");
const ExtraIncome_1 = require("./entities/ExtraIncome");
const AdminActivityLog_1 = require("./entities/AdminActivityLog");
const GourmetClient_1 = require("./entities/GourmetClient");
const GourmetConfig_1 = require("./entities/GourmetConfig");
exports.AppDataSource = new typeorm_1.DataSource({
    type: "mysql",
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
    entities: [User_1.User, StockProduct_1.StockProduct, StockPurchase_1.StockPurchase, StockPurchaseItem_1.StockPurchaseItem, DishRecipe_1.DishRecipe, StockMovement_1.StockMovement, StockLoss_1.StockLoss, Expense_1.Expense, ExtraIncome_1.ExtraIncome, AdminActivityLog_1.AdminActivityLog, GourmetClient_1.GourmetClient, GourmetConfig_1.GourmetConfig], // acá van tus entidades
    logging: true,
    synchronize: true,
});

import { AppDataSource } from "../../db";
import { StockProduct } from "../../entities/StockProduct";
import { StockPurchase } from "../../entities/StockPurchase";
import { StockPurchaseItem } from "../../entities/StockPurchaseItem";
import { DishRecipe } from "../../entities/DishRecipe";
import { StockMovement, MovementType } from "../../entities/StockMovement";
import { StockLoss } from "../../entities/StockLoss";
import { Expense } from "../../entities/Expense";
import { ExtraIncome } from "../../entities/ExtraIncome";

const toNumber = (v: any): number => Number(v || 0);
const fmt = (n: number): number => Math.round(n * 1000) / 1000;

// Factor de conversión del costo: cost_price está por unidad de presentación.
// - kg/weight (stock en gramos): se divide por 1000 para obtener costo por gramo.
// - package (stock en unidades sueltas): se divide por las unidades que trae el paquete.
const costFactorFor = (unitType?: string, unitsPerPackage?: number): number => {
  if (unitType === 'kg' || unitType === 'weight') return 1000;
  if (unitType === 'package') return Math.max(1, toNumber(unitsPerPackage) || 1);
  return 1;
};

// Indica si el producto se maneja por peso (gramos) o por volumen (ml) o unidades
export const isWeightLike = (unitType?: string): boolean =>
  unitType === 'kg' || unitType === 'g' || unitType === 'weight';

// ─── Productos ────────────────────────────────────────────────
export const listProducts = async (): Promise<StockProduct[]> => {
  return AppDataSource.getRepository(StockProduct).find({ where: { is_active: true }, order: { name: 'ASC' } });
};

export const createProduct = async (data: Partial<StockProduct>): Promise<StockProduct> => {
  const repo = AppDataSource.getRepository(StockProduct);
  const product = repo.create(data);
  return repo.save(product);
};

export const updateProduct = async (id: number, data: Partial<StockProduct>): Promise<StockProduct | null> => {
  const repo = AppDataSource.getRepository(StockProduct);
  const product = await repo.findOneBy({ id });
  if (!product) return null;
  Object.assign(product, data);
  return repo.save(product);
};

export const deleteProduct = async (id: number): Promise<boolean> => {
  const repo = AppDataSource.getRepository(StockProduct);
  // Soft delete: marca como inactivo para conservar el histórico de movimientos/compras/recetas
  const result = await repo.update({ id }, { is_active: false });
  return (result.affected || 0) > 0;
};

// ─── Compras ──────────────────────────────────────────────────
// hasInvoice (opcional): true = solo compras con factura, false = solo sin factura
export const listPurchases = async (month?: number, year?: number, hasInvoice?: boolean): Promise<any[]> => {
  const repo = AppDataSource.getRepository(StockPurchase);

  let query = repo
    .createQueryBuilder('p')
    .leftJoinAndSelect('p.items', 'items')
    .leftJoinAndSelect('items.product', 'product')
    .orderBy('p.purchase_date', 'DESC')
    .addOrderBy('p.id', 'DESC');

  if (month && year) {
    query = query.where('MONTH(p.purchase_date) = :month AND YEAR(p.purchase_date) = :year', { month, year });
  }

  // Filtro opcional por factura (compras con/sin factura)
  if (hasInvoice === true || hasInvoice === false) {
    query = (month && year)
      ? query.andWhere('p.has_invoice = :hasInvoice', { hasInvoice })
      : query.where('p.has_invoice = :hasInvoice', { hasInvoice });
  }

  const purchases = await query.getMany();
  return purchases.map(p => ({
    ...p,
    total_cost: toNumber(p.total_cost),
    discount_percent: toNumber(p.discount_percent),
    discount_amount: toNumber(p.discount_amount),
    // Tolerante a boolean (TypeORM) o 1/0 (driver MySQL crudo)
    has_invoice: !!p.has_invoice,
    subtotal: fmt(toNumber(p.total_cost) + toNumber(p.discount_amount)),
    items: (p.items || []).map(i => ({
      ...i,
      quantity: toNumber(i.quantity),
      unit_cost: toNumber(i.unit_cost),
      total_cost: toNumber(i.total_cost),
    })),
  }));
};

export const createPurchase = async (data: {
  supplier?: string;
  purchase_date: string;
  notes?: string;
  discount_percent?: number;
  discount_type?: 'percent' | 'fixed';
  discount_amount?: number;
  has_invoice?: boolean;
  items: { product_id: number; quantity: number; unit_cost: number; packages_count?: number; units_per_package?: number }[];
}): Promise<any> => {
  return AppDataSource.manager.transaction(async (manager) => {
    const purchaseRepo = manager.getRepository(StockPurchase);
    const itemRepo = manager.getRepository(StockPurchaseItem);
    const productRepo = manager.getRepository(StockProduct);
    const movementRepo = manager.getRepository(StockMovement);

    // Lógica de descuento: puede ser % o valor fijo en guaraníes
    const discountType = data.discount_type === 'fixed' ? 'fixed' : 'percent';
    const discountPercent = discountType === 'percent' ? Math.min(100, Math.max(0, toNumber(data.discount_percent))) : 0;
    const rawFixedAmount = discountType === 'fixed' ? Math.max(0, toNumber(data.discount_amount)) : 0;

    const purchase = await purchaseRepo.save(purchaseRepo.create({
      supplier: data.supplier || '',
      purchase_date: data.purchase_date,
      notes: data.notes || '',
      discount_percent: discountPercent,
      discount_type: discountType,
      has_invoice: data.has_invoice === true,
      total_cost: 0,
    }));

    let subtotal = 0;
    const savedItems: any[] = [];

    for (const line of data.items) {
      const qty = fmt(toNumber(line.quantity));
      const unitCost = toNumber(line.unit_cost);
      const lineTotal = fmt(qty * unitCost);
      subtotal += lineTotal;

      const item = await itemRepo.save(itemRepo.create({
        purchase_id: purchase.id,
        product_id: line.product_id,
        quantity: qty,
        unit_cost: unitCost,
        total_cost: lineTotal,
        packages_count: line.packages_count || null,
        units_per_package: line.units_per_package || null,
      } as any));

      const product = await productRepo.findOneBy({ id: line.product_id });
      if (product) {
        const current = fmt(toNumber(product.stock_quantity) + qty);
        await productRepo.update(product.id, { stock_quantity: current });
        await movementRepo.save(movementRepo.create({
          product_id: product.id,
          type: 'purchase_in',
          quantity: qty,
          reference_type: 'purchase',
          reference_id: String(purchase.id),
          note: `Compra ${purchase.supplier ? 'de ' + purchase.supplier : ''}`.trim(),
        }));
      }

      savedItems.push({ ...item, quantity: qty, unit_cost: unitCost, total_cost: lineTotal, packages_count: line.packages_count || null, units_per_package: line.units_per_package || null });
    }

    const discountAmount = discountType === 'fixed'
      ? fmt(Math.min(rawFixedAmount, subtotal)) // no puede ser mayor al subtotal
      : fmt(subtotal - subtotal * (discountPercent > 0 ? (100 - discountPercent) / 100 : 1));

    const totalCost = fmt(subtotal - discountAmount);

    await purchaseRepo.update(purchase.id, {
      total_cost: totalCost,
      discount_amount: discountAmount,
      discount_type: discountType,
    });

    return {
      ...purchase,
      subtotal: fmt(subtotal),
      discount_amount: discountAmount,
      total_cost: totalCost,
      items: savedItems,
    };
  });
};

export const deletePurchase = async (id: number): Promise<boolean> => {
  return AppDataSource.manager.transaction(async (manager) => {
    const itemRepo = manager.getRepository(StockPurchaseItem);
    const productRepo = manager.getRepository(StockProduct);
    const movementRepo = manager.getRepository(StockMovement);

    const items = await itemRepo.findBy({ purchase_id: id });
    for (const item of items) {
      const qty = fmt(toNumber(item.quantity));
      const product = await productRepo.findOneBy({ id: item.product_id });
      if (product) {
        const current = fmt(toNumber(product.stock_quantity) - qty);
        await productRepo.update(product.id, { stock_quantity: current });
        await movementRepo.save(movementRepo.create({
          product_id: product.id,
          type: 'adjustment',
          quantity: -qty,
          reference_type: 'purchase',
          reference_id: String(id),
          note: `Anulación de compra #${id}`,
        }));
      }
    }

    await itemRepo.delete({ purchase_id: id });
    const result = await manager.getRepository(StockPurchase).delete({ id });
    return (result.affected || 0) > 0;
  });
};

export const updatePurchase = async (id: number, data: any): Promise<any> => {
  return AppDataSource.manager.transaction(async (manager) => {
    const purchaseRepo = manager.getRepository(StockPurchase);
    const itemRepo = manager.getRepository(StockPurchaseItem);
    const productRepo = manager.getRepository(StockProduct);
    const movementRepo = manager.getRepository(StockMovement);

    const purchase = await purchaseRepo.findOneBy({ id });
    if (!purchase) throw new Error('Compra no encontrada');

    // 1. Revertir stock de los items actuales
    const oldItems = await itemRepo.findBy({ purchase_id: id });
    for (const item of oldItems) {
      const product = await productRepo.findOneBy({ id: item.product_id });
      if (product) {
        const current = fmt(toNumber(product.stock_quantity) + toNumber(item.quantity));
        await productRepo.update(product.id, { stock_quantity: current });
        await movementRepo.save(movementRepo.create({
          product_id: product.id,
          type: 'restock_in',
          quantity: toNumber(item.quantity),
          reference_type: 'purchase',
          reference_id: String(id),
          note: `Reversión por edición de compra #${id}`,
        }));
      }
    }

    // 2. Actualizar cabecera (lógica de descuento: % o monto fijo)
    const discountType = data.discount_type === 'fixed' ? 'fixed' : 'percent';
    const discountPercent = discountType === 'percent' ? Math.min(100, Math.max(0, toNumber(data.discount_percent))) : 0;
    const rawFixedAmount = discountType === 'fixed' ? Math.max(0, toNumber(data.discount_amount)) : 0;

    const updatedPurchase = await purchaseRepo.save(purchaseRepo.create({
      ...purchase,
      id,
      supplier: data.supplier || '',
      purchase_date: data.purchase_date,
      notes: data.notes || '',
      discount_percent: discountPercent,
      discount_type: discountType,
      // Si el cliente no envía has_invoice, se conserva el valor actual de la compra
      has_invoice: data.has_invoice === true || data.has_invoice === false ? data.has_invoice : (purchase.has_invoice ?? false),
    }));

    // 3. Registrar nuevos items y descontar stock
    await itemRepo.delete({ purchase_id: id });
    let subtotal = 0;
    const savedItems: any[] = [];

    for (const line of data.items) {
      const qty = fmt(toNumber(line.quantity));
      const unitCost = toNumber(line.unit_cost);
      const lineTotal = fmt(qty * unitCost);
      subtotal += lineTotal;

      const item = await itemRepo.save(itemRepo.create({
        purchase_id: updatedPurchase.id,
        product_id: line.product_id,
        quantity: qty,
        unit_cost: unitCost,
        total_cost: lineTotal,
        packages_count: line.packages_count || null,
        units_per_package: line.units_per_package || null,
      }));

      const product = await productRepo.findOneBy({ id: line.product_id });
      if (product) {
        const current = fmt(toNumber(product.stock_quantity) + qty);
        await productRepo.update(product.id, { stock_quantity: current });
        await movementRepo.save(movementRepo.create({
          product_id: product.id,
          type: 'purchase_in',
          quantity: qty,
          reference_type: 'purchase',
          reference_id: String(updatedPurchase.id),
          note: `Compra editada ${updatedPurchase.supplier ? 'de ' + updatedPurchase.supplier : ''}`,
        }));
      }
      savedItems.push({ ...item, quantity: qty, unit_cost: unitCost, total_cost: lineTotal });
    }

    const discountAmount = discountType === 'fixed'
      ? fmt(Math.min(rawFixedAmount, subtotal)) // no puede ser mayor al subtotal
      : fmt(subtotal - subtotal * (discountPercent > 0 ? (100 - discountPercent) / 100 : 1));

    const totalCost = fmt(subtotal - discountAmount);

    await purchaseRepo.update(updatedPurchase.id, {
      total_cost: totalCost,
      discount_amount: discountAmount,
      discount_type: discountType,
    });

    return {
      ...updatedPurchase,
      subtotal: fmt(subtotal),
      discount_amount: discountAmount,
      total_cost: totalCost,
      items: savedItems,
    };
  });
};

// ─── Recetas ──────────────────────────────────────────────────
export const listRecipes = async (dishId?: string): Promise<any[]> => {
  const repo = AppDataSource.getRepository(DishRecipe);
  let query = repo
    .createQueryBuilder('r')
    .leftJoinAndSelect('r.product', 'product');

  if (dishId) {
    query = query.where('r.dish_id = :dishId', { dishId });
  }

  const recipes = await query.orderBy('r.id', 'ASC').getMany();
  return recipes.map(r => ({
    ...r,
    quantity: toNumber(r.quantity),
    product_name: r.product?.name,
    product_unit_type: r.product?.unit_type,
  }));
};

// Reemplaza la receta completa de un plato
export const saveRecipe = async (dishId: string, lines: { product_id: number; quantity: number }[]): Promise<any[]> => {
  return AppDataSource.manager.transaction(async (manager) => {
    const repo = manager.getRepository(DishRecipe);
    await repo.delete({ dish_id: dishId });

    const saved: any[] = [];
    for (const line of lines) {
      const recipe = await repo.save(repo.create({
        dish_id: dishId,
        product_id: line.product_id,
        quantity: fmt(toNumber(line.quantity)),
      }));
      saved.push(recipe);
    }
    return saved;
  });
};

// ─── Movimientos / Stock ──────────────────────────────────────
export const applyMovements = async (
  type: Exclude<MovementType, 'purchase_in'>,
  referenceType: string,
  referenceId: string,
  deductions: { product_id: number; quantity: number }[]
): Promise<{ ok: boolean; insufficient: { product_id: number; name: string; quantity: number }[]; movements: any[] }> => {
  return AppDataSource.manager.transaction(async (manager) => {
    const productRepo = manager.getRepository(StockProduct);
    const movementRepo = manager.getRepository(StockMovement);
    const insufficient: any[] = [];
    const movements: any[] = [];

    for (const d of deductions) {
      const rawQty = toNumber(d.quantity);
      const absQty = fmt(Math.abs(rawQty));
      if (absQty <= 0) continue;

      const product = await productRepo.findOneBy({ id: d.product_id });
      if (!product) {
        insufficient.push({ product_id: d.product_id, name: 'Desconocido', quantity: absQty });
        continue;
      }

      // Para adjustment el quantity llega con signo ya incluido; para sale/loss siempre es negativo; para restock_in positivo
      let signedQty: number;
      if (type === 'adjustment') {
        signedQty = fmt(toNumber(d.quantity));
      } else if (type === 'restock_in') {
        signedQty = absQty;
      } else {
        signedQty = -absQty;
      }

      const current = fmt(toNumber(product.stock_quantity) + signedQty);

      if (current < 0 && type !== 'adjustment' && type !== 'restock_in') {
        insufficient.push({ product_id: product.id, name: product.name, quantity: Math.abs(current) });
      }

      await productRepo.update(product.id, { stock_quantity: Math.max(0, current) });
      const movement = await movementRepo.save(movementRepo.create({
        product_id: product.id,
        type,
        quantity: signedQty,
        reference_type: referenceType,
        reference_id: referenceId,
        note: type === 'sale_out' ? 'Salida por venta' : type === 'loss_out' ? 'Salida por pérdida' : type === 'restock_in' ? 'Devolución por cancelación' : 'Ajuste de stock',
      }));
      movements.push({ ...movement, quantity: signedQty });
    }

    return { ok: insufficient.length === 0, insufficient, movements };
  });
};

// Deducción por receta de un plato vendido (dado el id del plato y la cantidad)
export const deductByRecipes = async (
  referenceType: string,
  referenceId: string,
  items: { dish_id: string; quantity: number }[]
): Promise<{ ok: boolean; insufficient: any[]; movements: any[]; noRecipe: string[] }> => {
  const repo = AppDataSource.getRepository(DishRecipe);
  const deductions: { product_id: number; quantity: number }[] = [];
  const noRecipe: string[] = [];

  for (const item of items) {
    const recipes = await repo.find({ where: { dish_id: item.dish_id }, relations: ['product'] });
    const qtyMultiplier = toNumber(item.quantity);

    if (recipes.length === 0) {
      // Platos sin receta: no se puede descontar nada
      noRecipe.push(item.dish_id);
      continue;
    }

    for (const recipe of recipes) {
      deductions.push({
        product_id: recipe.product_id,
        quantity: fmt(toNumber(recipe.quantity) * qtyMultiplier),
      });
    }
  }

  const result = await applyMovements('sale_out', referenceType, referenceId, deductions);
  return { ...result, noRecipe };
};

// Reversión de stock por receta (pedido cancelado / devolución). Suma de vuelta lo deducido.
export const restockByRecipes = async (
  referenceType: string,
  referenceId: string,
  items: { dish_id: string; quantity: number }[]
): Promise<{ ok: boolean; insufficient: any[]; movements: any[] }> => {
  const repo = AppDataSource.getRepository(DishRecipe);
  const deductions: { product_id: number; quantity: number }[] = [];

  for (const item of items) {
    const recipes = await repo.find({ where: { dish_id: item.dish_id }, relations: ['product'] });
    const qtyMultiplier = toNumber(item.quantity);

    for (const recipe of recipes) {
      deductions.push({
        product_id: recipe.product_id,
        quantity: fmt(toNumber(recipe.quantity) * qtyMultiplier),
      });
    }
  }

  return applyMovements('restock_in', referenceType, referenceId, deductions);
};

// ─── Pérdidas ─────────────────────────────────────────────────
export const listLosses = async (month?: number, year?: number): Promise<any[]> => {
  const repo = AppDataSource.getRepository(StockLoss);
  let query = repo
    .createQueryBuilder('l')
    .leftJoinAndSelect('l.product', 'product')
    .orderBy('l.loss_date', 'DESC')
    .addOrderBy('l.id', 'DESC');

  if (month && year) {
    query = query.where('MONTH(l.loss_date) = :month AND YEAR(l.loss_date) = :year', { month, year });
  }

  const losses = await query.getMany();
  return losses.map(l => ({
    ...l,
    quantity: toNumber(l.quantity),
    product_name: l.product?.name,
    product_unit_type: l.product?.unit_type,
    product_units_per_package: l.product?.units_per_package,
    estimated_cost: fmt(toNumber(l.quantity) * (toNumber(l.product?.cost_price) / costFactorFor(l.product?.unit_type, l.product?.units_per_package))),
  }));
};

export const createLoss = async (data: {
  product_id: number;
  quantity: number;
  reason?: string;
  loss_date: string;
}): Promise<any> => {
  return AppDataSource.manager.transaction(async (manager) => {
    const repo = manager.getRepository(StockLoss);
    const movementRepo = manager.getRepository(StockMovement);
    const productRepo = manager.getRepository(StockProduct);

    const product = await productRepo.findOneBy({ id: data.product_id });
    if (!product) throw new Error('Producto no encontrado');

    const qty = fmt(toNumber(data.quantity));
    if (qty <= 0) throw new Error('La cantidad debe ser mayor a 0');

    const loss = await repo.save(repo.create({
      product_id: data.product_id,
      quantity: qty,
      reason: data.reason || '',
      loss_date: data.loss_date,
    }));

    const current = fmt(toNumber(product.stock_quantity) - qty);
    await productRepo.update(product.id, { stock_quantity: Math.max(0, current) });

    await movementRepo.save(movementRepo.create({
      product_id: product.id,
      type: 'loss_out',
      quantity: -qty,
      reference_type: 'loss',
      reference_id: String(loss.id),
      note: `Pérdida: ${data.reason || 'Sin motivo'}`,
    }));

    return {
      ...loss,
      quantity: qty,
      product_name: product.name,
      product_unit_type: product.unit_type,
      product_units_per_package: product.units_per_package,
      estimated_cost: fmt(qty * (toNumber(product.cost_price) / costFactorFor(product.unit_type, product.units_per_package))),
    };
  });
};

// Editar una pérdida: revierte el efecto anterior y aplica el nuevo
export const updateLoss = async (id: number, data: {
  product_id: number;
  quantity: number;
  reason?: string;
  loss_date: string;
}): Promise<any> => {
  return AppDataSource.manager.transaction(async (manager) => {
    const lossRepo = manager.getRepository(StockLoss);
    const movementRepo = manager.getRepository(StockMovement);
    const productRepo = manager.getRepository(StockProduct);

    const loss = await lossRepo.findOneBy({ id });
    if (!loss) throw new Error('Pérdida no encontrada');

    const oldQty = fmt(toNumber(loss.quantity));
    const newQty = fmt(toNumber(data.quantity));
    if (newQty <= 0) throw new Error('La cantidad debe ser mayor a 0');

    const newProduct = await productRepo.findOneBy({ id: data.product_id });
    if (!newProduct) throw new Error('Producto no encontrado');

    // Si cambió el producto: revertir stock en el viejo y descontar en el nuevo
    if (loss.product_id !== data.product_id) {
      const oldProduct = await productRepo.findOneBy({ id: loss.product_id });
      if (oldProduct) {
        await productRepo.update(oldProduct.id, { stock_quantity: fmt(toNumber(oldProduct.stock_quantity) + oldQty) });
        await movementRepo.save(movementRepo.create({
          product_id: oldProduct.id,
          type: 'restock_in',
          quantity: oldQty,
          reference_type: 'loss',
          reference_id: String(id),
          note: `Reversión de pérdida #${id} (cambio de producto)`,
        }));
      }

      await productRepo.update(newProduct.id, { stock_quantity: Math.max(0, fmt(toNumber(newProduct.stock_quantity) - newQty)) });
      await movementRepo.save(movementRepo.create({
        product_id: newProduct.id,
        type: 'loss_out',
        quantity: -newQty,
        reference_type: 'loss',
        reference_id: String(id),
        note: `Pérdida editada: ${data.reason || 'Sin motivo'}`,
      }));
    } else {
      // Mismo producto: solo ajustar la diferencia
      const diff = fmt(newQty - oldQty);
      if (diff !== 0) {
        // diff > 0 -> descontar más | diff < 0 -> devolver
        const current = fmt(toNumber(newProduct.stock_quantity) - diff);
        await productRepo.update(newProduct.id, { stock_quantity: Math.max(0, current) });

        await movementRepo.save(movementRepo.create({
          product_id: newProduct.id,
          type: diff > 0 ? 'loss_out' : 'restock_in',
          quantity: -diff, // si diff>0 => negativo; si diff<0 => positivo
          reference_type: 'loss',
          reference_id: String(id),
          note: `Ajuste por edición de pérdida #${id}`,
        }));
      }
    }

    const updated = await lossRepo.save({
      ...loss,
      product_id: data.product_id,
      quantity: newQty,
      reason: data.reason || '',
      loss_date: data.loss_date,
    });

    return {
      ...updated,
      quantity: newQty,
      product_name: newProduct.name,
      product_unit_type: newProduct.unit_type,
      product_units_per_package: newProduct.units_per_package,
      estimated_cost: fmt(newQty * (toNumber(newProduct.cost_price) / costFactorFor(newProduct.unit_type, newProduct.units_per_package))),
    };
  });
};

// Eliminar una pérdida: devuelve la cantidad al stock y borra el registro
export const deleteLoss = async (id: number): Promise<boolean> => {
  return AppDataSource.manager.transaction(async (manager) => {
    const lossRepo = manager.getRepository(StockLoss);
    const movementRepo = manager.getRepository(StockMovement);
    const productRepo = manager.getRepository(StockProduct);

    const loss = await lossRepo.findOneBy({ id });
    if (!loss) return false;

    const product = await productRepo.findOneBy({ id: loss.product_id });
    if (product) {
      const qty = fmt(toNumber(loss.quantity));
      await productRepo.update(product.id, { stock_quantity: fmt(toNumber(product.stock_quantity) + qty) });
      await movementRepo.save(movementRepo.create({
        product_id: product.id,
        type: 'restock_in',
        quantity: qty,
        reference_type: 'loss',
        reference_id: String(id),
        note: `Reversión de pérdida #${id} (eliminada)`,
      }));
    }

    await lossRepo.delete({ id });
    return true;
  });
};

// ─── Gastos operativos ────────────────────────────────────────
export const listExpenses = async (month?: number, year?: number, hasInvoice?: boolean): Promise<any[]> => {
  const repo = AppDataSource.getRepository(Expense);
  let query = repo
    .createQueryBuilder('e')
    .orderBy('e.expense_date', 'DESC')
    .addOrderBy('e.id', 'DESC');

  if (month && year) {
    query = query.where('MONTH(e.expense_date) = :month AND YEAR(e.expense_date) = :year', { month, year });
  }

  if (hasInvoice === true || hasInvoice === false) {
    query = month && year
      ? query.andWhere('e.has_invoice = :hasInvoice', { hasInvoice })
      : query.where('e.has_invoice = :hasInvoice', { hasInvoice });
  }

  const expenses = await query.getMany();
  return expenses.map(e => ({ ...e, amount: toNumber(e.amount) }));
};

export const createExpense = async (data: {
  description: string;
  category: Expense['category'];
  amount: number;
  expense_date: string;
  notes?: string;
  has_invoice?: boolean;
  invoice_number?: string | null;
}): Promise<Expense> => {
  const repo = AppDataSource.getRepository(Expense);
  const hasInvoice = data.has_invoice === true;
  const expense = repo.create({
    description: data.description,
    category: (data.category || 'otros') as Expense['category'],
    amount: fmt(toNumber(data.amount)),
    expense_date: data.expense_date,
    notes: data.notes || '',
    has_invoice: hasInvoice,
    invoice_number: hasInvoice ? data.invoice_number?.trim() || null : null,
  });
  return repo.save(expense);
};

export const updateExpense = async (id: number, data: Partial<Expense>): Promise<Expense | null> => {
  const repo = AppDataSource.getRepository(Expense);
  const expense = await repo.findOneBy({ id });
  if (!expense) return null;
  const updateData = { ...data };
  if (updateData.amount !== undefined) updateData.amount = fmt(toNumber(updateData.amount));
  if (updateData.has_invoice === false) {
    updateData.invoice_number = null;
  } else if (typeof updateData.invoice_number === 'string') {
    updateData.invoice_number = updateData.invoice_number.trim() || null;
  }
  Object.assign(expense, updateData);
  return repo.save(expense);
};

export const deleteExpense = async (id: number): Promise<boolean> => {
  const repo = AppDataSource.getRepository(Expense);
  const result = await repo.delete({ id });
  return (result.affected || 0) > 0;
};

export const getExpensesTotal = async (month?: number, year?: number): Promise<number> => {
  const expenses = await listExpenses(month, year);
  return fmt(expenses.reduce((s, e) => s + toNumber(e.amount), 0));
};

export const listExtraIncomes = async (month?: number, year?: number, from?: string, to?: string): Promise<ExtraIncome[]> => {
  const repo = AppDataSource.getRepository(ExtraIncome);
  let query = repo.createQueryBuilder('ei').orderBy('ei.date', 'DESC');

  if (from && to) {
    query = query.where('ei.date >= :from AND ei.date <= :to', { from, to });
  } else if (month && year) {
    query = query.where('MONTH(ei.date) = :month AND YEAR(ei.date) = :year', { month, year });
  }

  return query.getMany();
};

export const createExtraIncome = async (data: Partial<ExtraIncome>): Promise<ExtraIncome> => {
  const repo = AppDataSource.getRepository(ExtraIncome);
  const income = repo.create(data);
  return repo.save(income);
};

export const updateExtraIncome = async (id: number, data: Partial<ExtraIncome>): Promise<ExtraIncome | null> => {
  const repo = AppDataSource.getRepository(ExtraIncome);
  const income = await repo.findOneBy({ id });
  if (!income) return null;
  Object.assign(income, data);
  return repo.save(income);
};

export const deleteExtraIncome = async (id: number): Promise<boolean> => {
  const repo = AppDataSource.getRepository(ExtraIncome);
  const result = await repo.delete({ id });
  return (result.affected || 0) > 0;
};

// ─── Reportes mensuales ───────────────────────────────────────
export const getMonthlyReport = async (month: number, year: number): Promise<any> => {
  const purchaseRepo = AppDataSource.getRepository(StockPurchase);
  const movementRepo = AppDataSource.getRepository(StockMovement);
  const expenseRepo = AppDataSource.getRepository(Expense);

  // Gasto mensual por compra (detalle)
  const purchases = await purchaseRepo
    .createQueryBuilder('p')
    .leftJoinAndSelect('p.items', 'items')
    .leftJoinAndSelect('items.product', 'product')
    .where('MONTH(p.purchase_date) = :month AND YEAR(p.purchase_date) = :year', { month, year })
    .orderBy('p.purchase_date', 'ASC')
    .getMany();

  const spendByProduct: Record<number, { product_id: number; name: string; unit_type: string; quantity: number; total_cost: number }> = {};
  let totalSpend = 0;
  let totalDiscount = 0;

  purchases.forEach(p => {
    const itemsSubtotal = (p.items || []).reduce((s, i) => s + toNumber(i.total_cost), 0);
    const discountAmount = toNumber(p.discount_amount);
    // factor de prorrateo = 1 - (descuento/subtotal). Funciona igual para % y para monto fijo
    // porque discount_amount siempre guarda el descuento neto en guaraníes.
    const discountFactor = itemsSubtotal > 0
      ? fmt((itemsSubtotal - discountAmount) / itemsSubtotal)
      : 1;
    totalDiscount += fmt(discountAmount);

    (p.items || []).forEach(item => {
      const id = item.product_id;
      const qty = toNumber(item.quantity);
      // Prorratear el descuento global de la compra en cada línea
      const cost = fmt(toNumber(item.total_cost) * discountFactor);
      totalSpend += cost;
      if (!spendByProduct[id]) {
        spendByProduct[id] = { product_id: id, name: item.product?.name || `Producto #${id}`, unit_type: item.product?.unit_type || 'unit', quantity: 0, total_cost: 0 };
      }
      spendByProduct[id].quantity = fmt(spendByProduct[id].quantity + qty);
      spendByProduct[id].total_cost = fmt(spendByProduct[id].total_cost + cost);
    });
  });

  // Pérdidas mensuales
  const losses = await listLosses(month, year);

  // Gastos operativos mensuales
  const expenses = await listExpenses(month, year);

  // Consumo mensual por ventas (salidas sale_out)
  const salesMovements = await movementRepo
    .createQueryBuilder('m')
    .leftJoinAndSelect('m.product', 'product')
    .where('m.type = :type AND MONTH(m.created_at) = :month AND YEAR(m.created_at) = :year', {
      type: 'sale_out',
      month,
      year,
    })
    .getMany();

  const consumptionByProduct: Record<number, { product_id: number; name: string; unit_type: string; quantity: number }> = {};
  salesMovements.forEach(m => {
    const id = m.product_id;
    const qty = Math.abs(toNumber(m.quantity));
    if (!consumptionByProduct[id]) {
      consumptionByProduct[id] = { product_id: id, name: m.product?.name || `Producto #${id}`, unit_type: m.product?.unit_type || 'unit', quantity: 0 };
    }
    consumptionByProduct[id].quantity = fmt(consumptionByProduct[id].quantity + qty);
  });

  return {
    month,
    year,
    totalSpend: fmt(totalSpend),
    totalDiscount: fmt(totalDiscount),
    spendByProduct: Object.values(spendByProduct).sort((a, b) => b.total_cost - a.total_cost),
    purchases,
    losses,
    totalLossValue: fmt(losses.reduce((s, l) => s + toNumber(l.estimated_cost), 0)),
    expenses,
    totalExpenses: fmt(expenses.reduce((s, e) => s + toNumber(e.amount), 0)),
    expensesByCategory: Object.values(
      expenses.reduce((acc: Record<string, { category: string; total: number }>, e) => {
        const cat = e.category || 'otros';
        if (!acc[cat]) acc[cat] = { category: cat, total: 0 };
        acc[cat].total = fmt(acc[cat].total + toNumber(e.amount));
        return acc;
      }, {})
    ).sort((a, b) => b.total - a.total),
    consumptionByProduct: Object.values(consumptionByProduct).sort((a, b) => b.quantity - a.quantity),
  };
};

// ─── Reporte por rango de fechas (para el dashboard de ganancias) ──
export const getRangeReport = async (from: string, to: string): Promise<any> => {
  const purchaseRepo = AppDataSource.getRepository(StockPurchase);
  const lossRepo = AppDataSource.getRepository(StockLoss);
  const expenseRepo = AppDataSource.getRepository(Expense);

  const purchases = await purchaseRepo
    .createQueryBuilder('p')
    .leftJoinAndSelect('p.items', 'items')
    .leftJoinAndSelect('items.product', 'product')
    .where('p.purchase_date >= :from AND p.purchase_date <= :to', { from, to })
    .orderBy('p.purchase_date', 'ASC')
    .getMany();

  const losses = await lossRepo
    .createQueryBuilder('l')
    .leftJoinAndSelect('l.product', 'product')
    .where('l.loss_date >= :from AND l.loss_date <= :to', { from, to })
    .orderBy('l.loss_date', 'ASC')
    .getMany();

  const expenses = await expenseRepo
    .createQueryBuilder('e')
    .where('e.expense_date >= :from AND e.expense_date <= :to', { from, to })
    .orderBy('e.expense_date', 'ASC')
    .getMany();

  const spendByProduct: Record<number, { product_id: number; name: string; unit_type: string; quantity: number; total_cost: number }> = {};
  let totalSpend = 0;
  let totalDiscount = 0;

  purchases.forEach(p => {
    const itemsSubtotal = (p.items || []).reduce((s, i) => s + toNumber(i.total_cost), 0);
    const discountAmount = toNumber(p.discount_amount);
    // factor = 1 - (descuento/subtotal): sirve para % y monto fijo (discount_amount siempre es el neto)
    const discountFactor = itemsSubtotal > 0
      ? fmt((itemsSubtotal - discountAmount) / itemsSubtotal)
      : 1;
    totalDiscount += fmt(discountAmount);

    (p.items || []).forEach(item => {
      const id = item.product_id;
      const qty = toNumber(item.quantity);
      const cost = fmt(toNumber(item.total_cost) * discountFactor);
      totalSpend += cost;
      if (!spendByProduct[id]) {
        spendByProduct[id] = { product_id: id, name: item.product?.name || `Producto #${id}`, unit_type: item.product?.unit_type || 'unit', quantity: 0, total_cost: 0 };
      }
      spendByProduct[id].quantity = fmt(spendByProduct[id].quantity + qty);
      spendByProduct[id].total_cost = fmt(spendByProduct[id].total_cost + cost);
    });
  });

  const totalLossValue = fmt(losses.reduce((s, l) => s + toNumber(l.quantity) * (toNumber(l.product?.cost_price) / costFactorFor(l.product?.unit_type, l.product?.units_per_package)), 0));
  const totalExpenses = fmt(expenses.reduce((s, e) => s + toNumber(e.amount), 0));

  return {
    from,
    to,
    totalSpend: fmt(totalSpend),
    totalDiscount: fmt(totalDiscount),
    purchasesCount: purchases.length,
    spendByProduct: Object.values(spendByProduct).sort((a, b) => b.total_cost - a.total_cost),
    lossesCount: losses.length,
    totalLossValue,
    expensesCount: expenses.length,
    totalExpenses,
  };
};
import { relations } from "drizzle-orm/relations";
import { users, refreshTokens, orders, categories, products, orderItems, orderStatusHistory, stock, stockMovements } from "./schema";

export const refreshTokensRelations = relations(refreshTokens, ({one}) => ({
	user: one(users, {
		fields: [refreshTokens.userId],
		references: [users.id]
	}),
}));

export const usersRelations = relations(users, ({many}) => ({
	refreshTokens: many(refreshTokens),
	orders: many(orders),
}));

export const ordersRelations = relations(orders, ({one, many}) => ({
	user: one(users, {
		fields: [orders.userId],
		references: [users.id]
	}),
	orderItems: many(orderItems),
	orderStatusHistories: many(orderStatusHistory),
	stockMovements: many(stockMovements),
}));

export const categoriesRelations = relations(categories, ({one, many}) => ({
	category: one(categories, {
		fields: [categories.parentId],
		references: [categories.id],
		relationName: "categories_parentId_categories_id"
	}),
	categories: many(categories, {
		relationName: "categories_parentId_categories_id"
	}),
	products: many(products),
}));

export const productsRelations = relations(products, ({one, many}) => ({
	category: one(categories, {
		fields: [products.categoryId],
		references: [categories.id]
	}),
	orderItems: many(orderItems),
	stocks: many(stock),
}));

export const orderItemsRelations = relations(orderItems, ({one}) => ({
	order: one(orders, {
		fields: [orderItems.orderId],
		references: [orders.id]
	}),
	product: one(products, {
		fields: [orderItems.productId],
		references: [products.id]
	}),
}));

export const stockRelations = relations(stock, ({one, many}) => ({
	product: one(products, {
		fields: [stock.productId],
		references: [products.id]
	}),
	stockMovements: many(stockMovements),
}));

export const stockMovementsRelations = relations(stockMovements, ({one}) => ({
	stock: one(stock, {
		fields: [stockMovements.productId],
		references: [stock.productId]
	}),
	order: one(orders, {
		fields: [stockMovements.orderId],
		references: [orders.id]
	}),
}));
export const orderStatusHistoryRelations = relations(orderStatusHistory, ({one}) => ({
	order: one(orders, {
		fields: [orderStatusHistory.orderId],
		references: [orders.id]
	}),
}));

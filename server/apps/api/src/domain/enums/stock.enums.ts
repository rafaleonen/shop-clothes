export enum StockMovementEnum {
  Reserve = "RESERVE",
  Release = "RELEASE",
  Commit = "COMMIT",
  Adjust = "ADJUST",
}
export type StockMovementType =
  (typeof StockMovementEnum)[keyof typeof StockMovementEnum];

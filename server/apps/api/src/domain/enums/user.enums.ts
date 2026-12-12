export enum UserRoleEnum {
  Customer = "CUSTOMER",
  Admin = "ADMIN",
}
export type UserRole = (typeof UserRoleEnum)[keyof typeof UserRoleEnum];

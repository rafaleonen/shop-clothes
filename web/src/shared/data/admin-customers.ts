export type AdminCustomer = {
  id: number;
  name: string;
  /** Somente dígitos (DDD + número). */
  phone: string;
  email: string;
};

export const adminCustomers: AdminCustomer[] = [
  { "id": 1001, "name": "Ana Souza", "phone": "11984213307", "email": "ana.souza@email.com" },
  { "id": 1002, "name": "Bruno Lima", "phone": "21997124580", "email": "bruno.lima@email.com" },
  { "id": 1003, "name": "Carla Dias", "phone": "31988551029", "email": "carla.dias@email.com" },
  { "id": 1004, "name": "Diego Martins", "phone": "11973406612", "email": "diego.martins@email.com" },
  { "id": 1005, "name": "Elisa Rocha", "phone": "41991287745", "email": "elisa.rocha@email.com" },
  { "id": 1006, "name": "Felipe Nunes", "phone": "51986032291", "email": "felipe.nunes@email.com" },
  { "id": 1007, "name": "Gabriela Alves", "phone": "11994578130", "email": "gabriela.alves@email.com" },
  { "id": 1008, "name": "Henrique Costa", "phone": "61982745506", "email": "henrique.costa@email.com" },
  { "id": 1009, "name": "Isabela Freitas", "phone": "85996310478", "email": "isabela.freitas@email.com" },
  { "id": 1010, "name": "João Pereira", "phone": "71981903364", "email": "joao.pereira@email.com" }
];

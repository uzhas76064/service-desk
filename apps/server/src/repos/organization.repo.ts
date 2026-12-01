import type { Organization, OrganizationAddress } from '@service-desk/shared';
import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';

export interface OrganizationRepo {
  list(): Promise<Organization[]>;
  create(name: string): Promise<Organization>;
  addAddress(id: number, address: string): Promise<OrganizationAddress | 'duplicate' | null>;
}

export class MemoryOrganizationRepo implements OrganizationRepo {
  private organizations: Organization[] = [];
  private nextAddressId = 1;

  async list() {
    return [...this.organizations].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }

  async create(name: string) {
    const organization = { id: this.organizations.length + 1, name, addresses: [] };
    this.organizations.push(organization);
    return organization;
  }

  async addAddress(id: number, address: string) {
    const organization = this.organizations.find((entry) => entry.id === id);
    if (!organization) return null;
    if (organization.addresses.some((entry) => entry.address.toLowerCase() === address.toLowerCase())) {
      return 'duplicate' as const;
    }
    const entry = { id: this.nextAddressId++, address };
    organization.addresses.push(entry);
    return entry;
  }
}

export class MysqlOrganizationRepo implements OrganizationRepo {
  constructor(private pool: Pool) {}

  async list() {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT c.id, c.name, a.id AS address_id, a.address
       FROM clients c LEFT JOIN client_addresses a ON a.client_id = c.id
       ORDER BY c.name, c.id, a.address, a.id`,
    );
    const organizations = new Map<number, Organization>();
    for (const row of rows) {
      let organization = organizations.get(row.id);
      if (!organization) {
        organization = { id: row.id, name: row.name, addresses: [] };
        organizations.set(row.id, organization);
      }
      if (row.address_id != null) organization.addresses.push({ id: row.address_id, address: row.address });
    }
    return [...organizations.values()];
  }

  async create(name: string) {
    const [result] = await this.pool.execute<ResultSetHeader>(
      'INSERT INTO clients (name, name_norm) VALUES (?, ?)', [name, name.toLowerCase()],
    );
    return { id: result.insertId, name, addresses: [] };
  }

  async addAddress(id: number, address: string) {
    try {
      const [result] = await this.pool.execute<ResultSetHeader>(
        'INSERT INTO client_addresses (client_id, address) SELECT id, ? FROM clients WHERE id = ?',
        [address, id],
      );
      return result.affectedRows ? { id: result.insertId, address } : null;
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ER_DUP_ENTRY') return 'duplicate' as const;
      throw error;
    }
  }
}

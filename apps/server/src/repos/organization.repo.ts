import type { Organization, OrganizationAddress, SaveOrganization } from '@service-desk/shared';
import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';

export interface OrganizationRepo {
  list(): Promise<Organization[]>;
  getById(id: number): Promise<Organization | null>;
  create(data: SaveOrganization): Promise<Organization>;
  update(id: number, data: SaveOrganization): Promise<Organization | null>;
  addAddress(id: number, address: string): Promise<OrganizationAddress | 'duplicate' | null>;
}

export class MemoryOrganizationRepo implements OrganizationRepo {
  private organizations: Organization[] = [];
  private nextAddressId = 1;

  async list() {
    return structuredClone(this.organizations).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }

  async getById(id: number) {
    return structuredClone(this.organizations.find((entry) => entry.id === id) ?? null);
  }

  async create(data: SaveOrganization) {
    const organization: Organization = {
      ...data, id: this.organizations.length + 1,
      addresses: data.addresses.map((address) => ({ id: this.nextAddressId++, address })),
    };
    this.organizations.push(organization);
    return structuredClone(organization);
  }

  async update(id: number, data: SaveOrganization) {
    const organization = this.organizations.find((entry) => entry.id === id);
    if (!organization) return null;
    const addresses = data.addresses.map((address) => {
      const existing = organization.addresses.find((entry) => entry.address.toLowerCase() === address.toLowerCase());
      return { id: existing?.id ?? this.nextAddressId++, address };
    });
    Object.assign(organization, data, { addresses });
    return structuredClone(organization);
  }

  async addAddress(id: number, address: string) {
    const organization = this.organizations.find((entry) => entry.id === id);
    if (!organization) return null;
    if (organization.addresses.some((entry) => entry.address.toLowerCase() === address.toLowerCase())) return 'duplicate' as const;
    const entry = { id: this.nextAddressId++, address };
    organization.addresses.push(entry);
    return { ...entry };
  }
}

export class MysqlOrganizationRepo implements OrganizationRepo {
  constructor(private pool: Pool) {}

  private async read(id?: number) {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT c.id, c.name, c.inn, c.contact_name, c.phone, c.phone_extra, a.id AS address_id, a.address
       FROM clients c LEFT JOIN client_addresses a ON a.client_id = c.id
       ${id === undefined ? '' : 'WHERE c.id = ?'} ORDER BY c.name, c.id, a.id`, id === undefined ? [] : [id],
    );
    const organizations = new Map<number, Organization>();
    for (const row of rows) {
      let organization = organizations.get(row.id);
      if (!organization) {
        organization = { id: row.id, name: row.name, inn: row.inn, contact_name: row.contact_name,
          phone: row.phone, phone_extra: row.phone_extra, addresses: [] };
        organizations.set(row.id, organization);
      }
      if (row.address_id != null) organization.addresses.push({ id: row.address_id, address: row.address });
    }
    return [...organizations.values()];
  }

  list() { return this.read(); }
  async getById(id: number) { return (await this.read(id))[0] ?? null; }

  private async save(id: number | null, data: SaveOrganization) {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const values = [data.name, data.name.toLowerCase(), data.inn, data.contact_name, data.phone, data.phone_extra];
      if (id === null) {
        const [result] = await conn.execute<ResultSetHeader>(
          'INSERT INTO clients (name, name_norm, inn, contact_name, phone, phone_extra) VALUES (?, ?, ?, ?, ?, ?)', values);
        id = result.insertId;
      } else {
        const [rows] = await conn.query<RowDataPacket[]>('SELECT id FROM clients WHERE id = ? FOR UPDATE', [id]);
        if (!rows.length) { await conn.rollback(); return null; }
        await conn.execute('UPDATE clients SET name=?, name_norm=?, inn=?, contact_name=?, phone=?, phone_extra=? WHERE id=?', [...values, id]);
      }
      const [previous] = await conn.query<RowDataPacket[]>('SELECT id, address FROM client_addresses WHERE client_id=?', [id]);
      const keptIds: number[] = [];
      const addresses: OrganizationAddress[] = [];
      for (const address of data.addresses) {
        const existing = previous.find((entry) => entry.address.toLowerCase() === address.toLowerCase());
        if (existing) {
          await conn.execute('UPDATE client_addresses SET address=? WHERE id=?', [address, existing.id]);
          keptIds.push(existing.id);
          addresses.push({ id: existing.id, address });
        } else {
          const [result] = await conn.execute<ResultSetHeader>('INSERT INTO client_addresses (client_id, address) VALUES (?, ?)', [id, address]);
          keptIds.push(result.insertId);
          addresses.push({ id: result.insertId, address });
        }
      }
      await conn.query(`DELETE FROM client_addresses WHERE client_id=?${keptIds.length ? ' AND id NOT IN (?)' : ''}`, keptIds.length ? [id, keptIds] : [id]);
      await conn.commit();
      return { ...data, id, addresses };
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally { conn.release(); }
  }

  async create(data: SaveOrganization) { return (await this.save(null, data))!; }
  update(id: number, data: SaveOrganization) { return this.save(id, data); }

  async addAddress(id: number, address: string) {
    try {
      const [result] = await this.pool.execute<ResultSetHeader>(
        'INSERT INTO client_addresses (client_id, address) SELECT id, ? FROM clients WHERE id = ?', [address, id]);
      return result.affectedRows ? { id: result.insertId, address } : null;
    } catch (error) {
      if ((error as { code?: string }).code === 'ER_DUP_ENTRY') return 'duplicate' as const;
      throw error;
    }
  }
}

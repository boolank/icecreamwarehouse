import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer } from './entities/customer.entity';
import { CustomerCategory } from './entities/customer-category.entity';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { paginateQuery } from '../../common/utils/pagination';

@Injectable()
export class CustomersService {
  constructor(
    @InjectRepository(Customer)
    private customerRepository: Repository<Customer>,
    @InjectRepository(CustomerCategory)
    private categoryRepository: Repository<CustomerCategory>,
  ) {}

  async findAllCategories() {
    return this.categoryRepository.find({
      where: { is_deleted: false },
      order: { id: 'ASC' },
    });
  }

  async findAllCustomers(query: PaginationQueryDto, categoryId?: number) {
    const qb = this.customerRepository
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.category', 'cat')
      .where('c.is_deleted = false');

    if (query.search?.trim()) {
      qb.andWhere(
        '(c.name ILIKE :search OR c.customer_code ILIKE :search OR c.pic_name ILIKE :search OR c.city ILIKE :search)',
        { search: `%${query.search.trim()}%` }
      );
    }

    if (categoryId) {
      qb.andWhere('c.category_id = :categoryId', { categoryId });
    }

    if (query.categoryName) {
      qb.andWhere('cat.category_name = :categoryName', {
        categoryName: query.categoryName,
      });
    }

    qb.orderBy('c.name', 'ASC');
    return paginateQuery(qb, query);
  }

  async findOneCustomer(id: number) {
    const customer = await this.customerRepository.findOne({
      where: { id, is_deleted: false },
      relations: ['category'],
    });

    if (!customer) {
      throw new NotFoundException({
        success: false,
        error: {
          code: 'CUSTOMER_NOT_FOUND',
          message: `Pelanggan dengan ID ${id} tidak ditemukan.`,
        },
      });
    }
    return customer;
  }

  async createCustomer(data: Partial<Customer>, userId?: number) {
    const customer = this.customerRepository.create({
      ...data,
      created_by: userId || null,
    });
    return this.customerRepository.save(customer);
  }

  async updateCustomer(id: number, data: Partial<Customer>, userId?: number) {
    const customer = await this.findOneCustomer(id);
    Object.assign(customer, data, { updated_by: userId || null });
    return this.customerRepository.save(customer);
  }

  async deleteCustomer(id: number, userId?: number) {
    const customer = await this.findOneCustomer(id);
    customer.is_deleted = true;
    customer.deleted_by = userId || null;
    customer.deleted_at = new Date();
    return this.customerRepository.save(customer);
  }
}


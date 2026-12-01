import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { CategoryResponse } from '../types/catalog-response.type';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(storeId: bigint): Promise<CategoryResponse[]> {
    const categories = await this.prisma.category.findMany({
      where: { storeId },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
      select: {
        id: true,
        storeId: true,
        name: true,
        isDefault: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    return categories.map((category) => ({
      ...category,
      id: category.id.toString(),
      storeId: category.storeId.toString(),
    }));
  }

  async create(storeId: bigint, name: string): Promise<CategoryResponse> {
    try {
      const category = await this.prisma.category.create({
        data: { storeId, name: name.trim() },
      });
      return {
        ...category,
        id: category.id.toString(),
        storeId: category.storeId.toString(),
      };
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('A category with this name already exists');
      }
      throw error;
    }
  }

  async rename(
    storeId: bigint,
    categoryId: bigint,
    name: string,
  ): Promise<CategoryResponse> {
    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, storeId },
      select: { id: true },
    });
    if (!category) throw new NotFoundException('Category not found in this store');

    try {
      const updated = await this.prisma.category.update({
        where: { id: category.id },
        data: { name: name.trim() },
      });
      return {
        ...updated,
        id: updated.id.toString(),
        storeId: updated.storeId.toString(),
      };
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('A category with this name already exists');
      }
      throw error;
    }
  }

  async delete(
    storeId: bigint,
    categoryId: bigint,
  ): Promise<{ id: string; deleted: true }> {
    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, storeId },
      select: { id: true, isDefault: true },
    });
    if (!category) throw new NotFoundException('Category not found in this store');
    if (category.isDefault) {
      throw new ConflictException('The default category cannot be deleted');
    }

    const productCount = await this.prisma.product.count({
      where: { storeId, categoryId },
    });
    if (productCount > 0) {
      throw new ConflictException('A category containing products cannot be deleted');
    }

    try {
      await this.prisma.category.delete({ where: { id: category.id } });
      return { id: category.id.toString(), deleted: true };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new ConflictException('This category is still in use');
      }
      throw error;
    }
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }
}

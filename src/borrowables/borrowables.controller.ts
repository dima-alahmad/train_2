import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';

import {
  type CreateBorrowableDto,
  type UpdateBorrowableDto,
} from '../library.dto.js';

import { BorrowablesService } from './borrowable.service.js';
import { DbIntPipe } from '../library/pipes/intpipe.js';
import { OptionalPublicationYear } from '../library/pipes/publication-yearpipe.js';
import { Roles } from '../library/guards/roles.decorator.js';
import { Public } from '../library/guards/public.decorator.js';

@Controller('borrowables')
export class BorrowablesController {
  constructor(private readonly borrowablesService: BorrowablesService) {}

  @Get()
  @Public()
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('type') type?: 'BOOK' | 'MAGAZINE' | 'DVD',
    @Query('id') id?: string,
    @Query('title') title?: string,
    @Query('author') author?: string,
    @Query('release') release?: string,
    @Query('sortBy') sortBy?: string,
    @Query('order') order?: string,
  ) {
    return this.borrowablesService.findPaginated({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      type,
      id,
      title,
      author,
      release,
      sortBy,
      order,
    });
  }
 @Get('summary')
  @Public()
  getSummaryList() {
    return this.borrowablesService.findSummaryList();
  }

 @Get('totals')
  @Roles(['admin'])
  getTotals() {
    return this.borrowablesService.getBorrowableTotals();
  }

  @Get('group-by-type')
  @Roles(['admin'])
  groupByType() {
    return this.borrowablesService.groupBorrowablesByType();
  }

  @Get(':id')
  findOne(@Param('id', DbIntPipe) id: number) {
    return this.borrowablesService.findById(id);
  }

  @Post()
  @Roles(['admin'])
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body() createBorrowableDto: CreateBorrowableDto,
    @OptionalPublicationYear() yearOfPublication?: number,
  ) {
    const payload =
      yearOfPublication !== undefined
        ? { ...createBorrowableDto, yearOfPublication }
        : createBorrowableDto;

    return this.borrowablesService.create(payload);
  }

  @Put(':id')
  @Roles(['admin'])
  replace(
    @Param('id', DbIntPipe) id: number,
    @Body() createBorrowableDto: CreateBorrowableDto,
    @OptionalPublicationYear() yearOfPublication?: number,
  ) {
    const payload =
      yearOfPublication !== undefined
        ? { ...createBorrowableDto, yearOfPublication }
        : createBorrowableDto;

    return this.borrowablesService.replace(id, payload);
  }

  @Patch(':id')
  @Roles(['admin'])
  updatePartial(
    @Param('id', DbIntPipe) id: number,
    @Body() partialData: UpdateBorrowableDto,
    @OptionalPublicationYear() yearOfPublication?: number,
  ) {
    const payload =
      yearOfPublication !== undefined
        ? { ...partialData, yearOfPublication }
        : partialData;

    return this.borrowablesService.update(id, payload);
  }

  @Delete(':id')
  @Roles(['admin'])
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', DbIntPipe) id: number): Promise<void> {
    await this.borrowablesService.remove(id);
  }

}
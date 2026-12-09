import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { objectIdSchema } from '../common/object-id.js';
import {
  type ClearVisitsInput,
  clearVisitsSchema,
  type DeleteVisitInput,
  deleteVisitSchema,
  HistoryPage,
  type ListVisitsInput,
  listVisitsSchema,
  RecordedVisit,
  type RecordVisitInput,
  recordVisitSchema,
  VisitsService,
} from './visits.service.js';

@Controller('visits')
export class VisitsController {
  constructor(private readonly visits: VisitsService) {}

  @Post()
  record(
    @Body({ schema: recordVisitSchema }) input: RecordVisitInput,
  ): Promise<RecordedVisit> {
    return this.visits.record(input);
  }

  @Get()
  list(
    @Query({ schema: listVisitsSchema }) input: ListVisitsInput,
  ): Promise<HistoryPage> {
    return this.visits.list(input);
  }

  @Delete()
  clear(
    @Query({ schema: clearVisitsSchema }) input: ClearVisitsInput,
  ): Promise<{ deleted: number }> {
    return this.visits.clear(input);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('id', { schema: objectIdSchema }) id: string,
    @Query({ schema: deleteVisitSchema }) input: DeleteVisitInput,
  ): Promise<void> {
    return this.visits.remove(id, input);
  }
}

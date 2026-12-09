import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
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
}

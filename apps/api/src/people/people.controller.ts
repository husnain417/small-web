import { Controller, Get, Query } from '@nestjs/common';
import { noQuerySchema } from '../common/query.js';
import { PeopleService, PersonSummary } from './people.service.js';

@Controller('people')
export class PeopleController {
  constructor(private readonly people: PeopleService) {}

  @Get()
  list(
    @Query({ schema: noQuerySchema }) _query: object,
  ): Promise<PersonSummary[]> {
    return this.people.list();
  }
}

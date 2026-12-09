import { Controller, Get, Query } from '@nestjs/common';
import {
  type SearchInput,
  SearchResponse,
  searchSchema,
  SearchService,
} from './search.service.js';

@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  search(
    @Query({ schema: searchSchema }) input: SearchInput,
  ): Promise<SearchResponse> {
    return this.searchService.search(input);
  }
}

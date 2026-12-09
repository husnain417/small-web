import { Controller, Get, Query } from '@nestjs/common';
import {
  type SearchInput,
  SearchResponse,
  searchSchema,
  SearchService,
  type SuggestInput,
  SuggestResponse,
  suggestSchema,
} from './search.service.js';

@Controller()
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get('search')
  search(
    @Query({ schema: searchSchema }) input: SearchInput,
  ): Promise<SearchResponse> {
    return this.searchService.search(input);
  }

  @Get('suggest')
  suggest(
    @Query({ schema: suggestSchema }) input: SuggestInput,
  ): Promise<SuggestResponse> {
    return this.searchService.suggest(input);
  }
}

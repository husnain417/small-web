import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { noQuerySchema } from '../common/query.js';
import {
  type PublishSiteInput,
  publishSiteSchema,
  SitePage,
  SitesService,
  SiteSummary,
} from './sites.service.js';

@Controller('sites')
export class SitesController {
  constructor(private readonly sites: SitesService) {}

  @Get()
  list(
    @Query({ schema: noQuerySchema }) _query: object,
  ): Promise<SiteSummary[]> {
    return this.sites.list();
  }

  @Get(':address')
  get(
    @Param('address') address: string,
    @Query({ schema: noQuerySchema }) _query: object,
  ): Promise<SitePage> {
    return this.sites.get(address);
  }

  @Post()
  publish(
    @Body({ schema: publishSiteSchema }) input: PublishSiteInput,
  ): Promise<SitePage> {
    return this.sites.publish(input);
  }
}

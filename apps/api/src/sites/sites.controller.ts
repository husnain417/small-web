import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { noQuerySchema } from '../common/query.js';
import {
  type DeleteSiteInput,
  deleteSiteSchema,
  type PublishSiteInput,
  publishSiteSchema,
  SitePage,
  SitesService,
  SiteSummary,
  type UpdateSiteInput,
  updateSiteSchema,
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

  @Put(':address')
  update(
    @Param('address') address: string,
    @Query({ schema: noQuerySchema }) _query: object,
    @Body({ schema: updateSiteSchema }) input: UpdateSiteInput,
  ): Promise<SitePage> {
    return this.sites.update(address, input);
  }

  @Delete(':address')
  @HttpCode(204)
  remove(
    @Param('address') address: string,
    @Query({ schema: deleteSiteSchema }) input: DeleteSiteInput,
  ): Promise<void> {
    return this.sites.remove(address, input);
  }
}

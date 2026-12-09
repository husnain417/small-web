import { Module } from '@nestjs/common';
import { SitesModule } from '../sites/sites.module.js';
import { SearchController } from './search.controller.js';
import { SearchService } from './search.service.js';

@Module({
  imports: [SitesModule],
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}

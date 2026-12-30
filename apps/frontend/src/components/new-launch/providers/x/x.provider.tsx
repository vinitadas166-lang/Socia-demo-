'use client';

import {
  PostComment,
  withProvider,
} from '@gitroom/frontend/components/new-launch/providers/high.order.provider';
import { XDto } from '@gitroom/nestjs-libraries/dtos/posts/providers-settings/x.dto';
import { XManualComponent } from '@gitroom/frontend/components/x-manual/x.manual.component';

export default withProvider({
  postComment: PostComment.POST,
  minimumCharacters: [],
  SettingsComponent: null,
  CustomPreviewComponent: XManualComponent,
  dto: XDto,
  maximumCharacters: 280,
  inlineImages: false,
});


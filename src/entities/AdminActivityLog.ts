import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity("admin_activity_logs")
export class AdminActivityLog {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: "int", nullable: true })
  user_id: number | null;

  @Column({ length: 150 })
  username: string;

  @Column({ type: "int", nullable: true })
  user_level: number | null;

  @Column({ length: 50 })
  action: string;

  @Column({ length: 100 })
  entity_type: string;

  @Column({ length: 100, nullable: true })
  entity_id: string | null;

  @Column({ type: "text" })
  description: string;

  @Column({ type: "json", nullable: true })
  metadata: Record<string, unknown> | null;

  @CreateDateColumn()
  created_at: Date;
}
